import type { CapacitorConfig } from "@capacitor/cli";

// The Android app is a native shell that loads the live Onyx web app,
// so every update you publish reaches the phone app instantly.
const config: CapacitorConfig = {
  appId: "app.onyx.messenger",
  appName: "Onyx",
  webDir: "capacitor-www",
  backgroundColor: "#0a0a0a",
  server: {
    url: "https://project--704c5640-71c8-42c6-a1c9-eecd6c4ab6c7.lovable.app/app",
    androidScheme: "https",
    cleartext: false,
  },
};

export default config;
