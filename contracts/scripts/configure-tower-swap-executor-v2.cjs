const fs = require("fs");
const path = require("path");
const hre = require("hardhat");
const { ethers } = hre;
const { assertWritableRpc } = require("./lib/assertWritableRpc.cjs");

const splitAddresses = (value) =>
  String(value || "")
    .split(",")
    .map((address) => address.trim())
    .filter((address) => ethers.isAddress(address));

const getNetworkEnv = (suffix) =>
  hre.network.name === "base"
    ? process.env[`TOWER_SWAP_EXECUTOR_BASE_${suffix}`] ||
      process.env[`TOWER_SWAP_EXECUTOR_V2_${suffix}`]
    : process.env[`TOWER_SWAP_EXECUTOR_V2_${suffix}`];

const readDeployment = () => {
  const deploymentFile = path.join(
    __dirname,
    "..",
    "deployments",
    `tower-swap-executor-v2-${hre.network.name}-deployment.json`,
  );
  if (!fs.existsSync(deploymentFile)) {
    return { deploymentFile, deployment: null };
  }

  return {
    deploymentFile,
    deployment: JSON.parse(fs.readFileSync(deploymentFile, "utf8")),
  };
};

const updateAllowlist = async (executor, method, addresses) => {
  for (const address of addresses) {
    const hasCode = (await ethers.provider.getCode(address)) !== "0x";
    if (!hasCode) {
      throw new Error(`${method} target has no code: ${address}`);
    }

    const alreadyAllowed = await executor[
      method === "setRouteTarget" ? "routeTargets" : "approvalSpenders"
    ](address);
    if (alreadyAllowed) {
      console.log(`${method} already allowlisted: ${address}`);
      continue;
    }

    const tx = await executor[method](address, true);
    await tx.wait();
    console.log(`${method} allowlisted: ${address}`);
  }
};

async function main() {
  await assertWritableRpc({
    ethers,
    network: hre.network,
    expectedChainId: hre.network.config.chainId,
  });

  const { deploymentFile, deployment } = readDeployment();
  const executorAddress =
    getNetworkEnv("ADDRESS") ||
    (hre.network.name === "base"
      ? process.env.TOWER_SWAP_EXECUTOR_BASE_ADDRESS
      : process.env.TOWER_SWAP_EXECUTOR_V2_ADDRESS) ||
    deployment?.executor;
  if (!ethers.isAddress(executorAddress || "")) {
    throw new Error(
      `Set ${
        hre.network.name === "base"
          ? "TOWER_SWAP_EXECUTOR_BASE_ADDRESS"
          : "TOWER_SWAP_EXECUTOR_V2_ADDRESS"
      }, or deploy the executor first.`,
    );
  }

  const executor = await ethers.getContractAt(
    "TowerSwapExecutorV2",
    executorAddress,
  );
  const treasury = getNetworkEnv("TREASURY");
  const feeBpsValue = getNetworkEnv("FEE_BPS");
  const routeTargets = splitAddresses(getNetworkEnv("ROUTE_TARGETS"));
  const approvalSpenders = splitAddresses(getNetworkEnv("APPROVAL_SPENDERS"));

  if (treasury) {
    if (!ethers.isAddress(treasury)) {
      throw new Error("Treasury must be a valid 0x address.");
    }
    const currentTreasury = await executor.treasury();
    if (currentTreasury.toLowerCase() !== treasury.toLowerCase()) {
      await (await executor.setTreasury(treasury)).wait();
      console.log(`Treasury updated: ${treasury}`);
    }
  }

  if (feeBpsValue != null && feeBpsValue !== "") {
    const feeBps = Number(feeBpsValue);
    if (!Number.isInteger(feeBps) || feeBps < 0 || feeBps > 1000) {
      throw new Error("Fee basis points must be an integer from 0 to 1000.");
    }
    if (Number(await executor.platformFeeBps()) !== feeBps) {
      await (await executor.setPlatformFeeBps(feeBps)).wait();
      console.log(`Platform fee updated: ${feeBps} bps`);
    }
  }

  await updateAllowlist(executor, "setRouteTarget", routeTargets);
  await updateAllowlist(executor, "setApprovalSpender", approvalSpenders);

  if (deployment) {
    const configured = {
      ...deployment,
      treasury: await executor.treasury(),
      feeBps: Number(await executor.platformFeeBps()),
      routeTargets: Array.from(
        new Set([...(deployment.routeTargets || []), ...routeTargets]),
      ),
      approvalSpenders: Array.from(
        new Set([...(deployment.approvalSpenders || []), ...approvalSpenders]),
      ),
      configuredAt: new Date().toISOString(),
    };
    fs.writeFileSync(deploymentFile, JSON.stringify(configured, null, 2));
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
