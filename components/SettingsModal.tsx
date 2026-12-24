"use client";
import { ShieldCheck, ShieldOff, X } from "lucide-react";
import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  slippageTolerance: number;
  onSlippageChange: (value: number) => void;
  title?: string;
  privacySwapEnabled?: boolean;
  onPrivacySwapChange?: (enabled: boolean) => void;
  privacySwapDisabled?: boolean;
}

const PRESET_SLIPPAGE = [0.1, 0.2, 0.5, 1, 5];

const SettingsModal = ({
  isOpen,
  onClose,
  slippageTolerance,
  onSlippageChange,
  title = "Swap Settings",
  privacySwapEnabled,
  onPrivacySwapChange,
  privacySwapDisabled = false,
}: SettingsModalProps) => {
  const isPreset = PRESET_SLIPPAGE.includes(slippageTolerance);
  const [customInput, setCustomInput] = useState(isPreset ? "" : String(slippageTolerance));

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4"
        onClick={onClose}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          transition={{ duration: 0.2 }}
          className="bg-card border border-border/50 rounded-2xl w-full max-w-md overflow-hidden shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between px-6 py-4 border-b border-border/50">
            <h3 className="text-base font-medium text-foreground/90">
              {title}
            </h3>
            <motion.button
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-card transition-colors"
              whileHover={{ scale: 1.1 }}
              whileTap={{ scale: 0.95 }}
            >
              <X className="w-5 h-5 text-muted-foreground" />
            </motion.button>
          </div>

          <div className="p-6">
            <div>
              <h4 className="text-sm text-muted-foreground mb-3">Slippage</h4>
              <div className="flex flex-wrap items-center gap-2">
                {PRESET_SLIPPAGE.map((value) => (
                  <motion.button
                    key={value}
                    onClick={() => {
                      onSlippageChange(value);
                      setCustomInput("");
                    }}
                    className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                      slippageTolerance === value
                        ? "bg-secondary text-foreground"
                        : "bg-secondary text-muted-foreground hover:bg-secondary/50"
                    }`}
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                  >
                    {value}%
                  </motion.button>
                ))}
              </div>
              <div className="flex items-center gap-2 mt-3">
                <motion.button
                  onClick={() => {
                    const parsed = parseFloat(customInput);
                    if (!Number.isNaN(parsed) && parsed > 0) onSlippageChange(parsed);
                  }}
                  className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                    !isPreset
                      ? "bg-secondary text-foreground"
                      : "bg-secondary text-muted-foreground hover:bg-secondary/50"
                  }`}
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                >
                  Custom
                </motion.button>
                <input
                  type="text"
                  value={customInput}
                  onChange={(e) => {
                    const value = e.target.value;
                    if (value === "" || /^\d*\.?\d*$/.test(value)) {
                      setCustomInput(value);
                      const parsed = parseFloat(value);
                      if (value && !Number.isNaN(parsed) && parsed > 0) onSlippageChange(parsed);
                    }
                  }}
                  placeholder="0.0"
                  className="flex-1 sm:w-20 bg-secondary border-0 rounded-lg px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground/60 outline-none focus:ring-1 focus:ring-border transition-all"
                />
              </div>
            </div>
            {typeof privacySwapEnabled === "boolean" && onPrivacySwapChange && (
              <div className="mt-5 border-t border-border/50 pt-5">
                <h4 className="text-sm text-muted-foreground mb-3">Privacy</h4>
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                        privacySwapEnabled
                          ? "bg-primary/15 text-primary"
                          : "bg-secondary text-muted-foreground"
                      }`}
                    >
                      {privacySwapEnabled ? (
                        <ShieldCheck className="h-4 w-4" />
                      ) : (
                        <ShieldOff className="h-4 w-4" />
                      )}
                    </span>
                    <p className="text-sm font-medium text-foreground">
                      Enable Privacy Swap
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={privacySwapEnabled}
                    aria-label="Enable Privacy Swap"
                    disabled={privacySwapDisabled}
                    onClick={() => onPrivacySwapChange(!privacySwapEnabled)}
                    className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full p-1 transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                      privacySwapEnabled ? "bg-primary" : "bg-secondary"
                    }`}
                  >
                    <span
                      className={`h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
                        privacySwapEnabled ? "translate-x-5" : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>
              </div>
            )}
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
};

export default SettingsModal;
export type { SettingsModalProps };
