"use client";

import React, { useMemo } from "react";
import { RainbowKitProvider, Theme } from "@rainbow-me/rainbowkit";
import { WagmiProvider } from "wagmi";
import { QueryClientProvider, QueryClient } from "@tanstack/react-query";
import { wagmiConfig } from "@/lib/wagmi-config";
import { TowerWalletAvatar } from "@/components/wallet/TowerWalletAvatar";
import { WalletConnectionTracker } from "@/components/providers/WalletConnectionTracker";
import { useTheme } from "@/components/providers/ThemeProvider";
import "@rainbow-me/rainbowkit/styles.css";

const queryClient = new QueryClient();

const darkTheme: Theme = {
  blurs: { modalOverlay: "blur(4px)" },
  colors: {
    accentColor: "#7bb8ff",
    accentColorForeground: "#0a0b0d",
    actionButtonBorder: "#27282c",
    actionButtonBorderMobile: "#27282c",
    actionButtonSecondaryBackground: "#1e1f22",
    closeButton: "#8d9097",
    closeButtonBackground: "#1e1f22",
    connectButtonBackground: "#7bb8ff",
    connectButtonBackgroundError: "hsl(0 84% 60%)",
    connectButtonInnerBackground: "#7bb8ff",
    connectButtonText: "#0a0b0d",
    connectButtonTextError: "#0a0b0d",
    connectionIndicator: "hsl(142 76% 45%)",
    downloadBottomCardBackground:
      "linear-gradient(180deg, #141417 0%, #101012 100%)",
    downloadTopCardBackground:
      "linear-gradient(180deg, #1a1a1d 0%, #141417 100%)",
    error: "hsl(0 84% 60%)",
    generalBorder: "#27282c",
    generalBorderDim: "#222326",
    menuItemBackground: "#1e1f22",
    modalBackdrop: "rgba(0, 0, 0, 0.6)",
    modalBackground: "#141417",
    modalBorder: "rgba(39, 40, 44, 0.5)",
    modalText: "hsl(210 40% 98%)",
    modalTextDim: "#8d9097",
    modalTextSecondary: "#8d9097",
    profileAction: "#1e1f22",
    profileActionHover: "#232427",
    profileForeground: "#141417",
    selectedOptionBorder: "#7bb8ff",
    standby: "#8d9097",
  },
  fonts: {
    body: 'var(--font-sora), -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  },
  radii: {
    actionButton: "9999px",
    connectButton: "9999px",
    menuButton: "12px",
    modal: "16px",
    modalMobile: "16px",
  },
  shadows: {
    connectButton: "0 4px 12px rgba(123, 184, 255, 0.15)",
    dialog: "0 20px 25px -5px rgba(0, 0, 0, 0.5)",
    profileDetailsAction: "0 2px 4px rgba(0, 0, 0, 0.3)",
    selectedOption: "0 0 0 1px #7bb8ff",
    selectedWallet: "0 0 0 2px #7bb8ff",
    walletLogo: "0 2px 4px rgba(0, 0, 0, 0.3)",
  },
};

const lightTheme: Theme = {
  ...darkTheme,
  colors: {
    ...darkTheme.colors,
    accentColor: "#4d95eb",
    accentColorForeground: "#ffffff",
    actionButtonBorder: "#e2e8f0",
    actionButtonBorderMobile: "#e2e8f0",
    actionButtonSecondaryBackground: "#eef2f7",
    closeButton: "#64748b",
    closeButtonBackground: "#eef2f7",
    connectButtonBackground: "#7bb8ff",
    connectButtonInnerBackground: "#7bb8ff",
    connectButtonText: "#0C0C0D",
    generalBorder: "#e2e8f0",
    generalBorderDim: "#edf2f7",
    menuItemBackground: "#eef2f7",
    modalBackdrop: "rgba(15, 23, 42, 0.35)",
    modalBackground: "#ffffff",
    modalBorder: "#e2e8f0",
    modalText: "#0f172a",
    modalTextDim: "#64748b",
    modalTextSecondary: "#64748b",
    profileAction: "#eef2f7",
    profileActionHover: "#e2e8f0",
    profileForeground: "#ffffff",
    standby: "#94a3b8",
  },
  shadows: {
    connectButton: "0 4px 12px rgba(77, 149, 235, 0.18)",
    dialog: "0 20px 25px -5px rgba(15, 23, 42, 0.12)",
    profileDetailsAction: "0 2px 4px rgba(15, 23, 42, 0.08)",
    selectedOption: "0 0 0 1px #4d95eb",
    selectedWallet: "0 0 0 2px #4d95eb",
    walletLogo: "0 2px 4px rgba(15, 23, 42, 0.08)",
  },
};

interface RainbowKitProviderProps {
  children: React.ReactNode;
}

export const CustomRainbowKitProvider = ({
  children,
}: RainbowKitProviderProps) => {
  const { theme } = useTheme();
  const rainbowTheme = useMemo(
    () => (theme === "light" ? lightTheme : darkTheme),
    [theme],
  );

  return (
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <RainbowKitProvider theme={rainbowTheme} avatar={TowerWalletAvatar}>
          <WalletConnectionTracker />
          {children}
        </RainbowKitProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
};
