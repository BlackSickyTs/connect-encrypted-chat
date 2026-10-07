import type { CapacitorConfig } from "@capacitor/cli";

// The Android app is a native shell that loads the live Onyx web app,
// so every update you publish reaches the phone app instantly.
const config: CapacitorConfig = {
  appId: "app.onyx.messenger",
  appName: "Onyx",
  webDir: "capacitor-www",
  backgroundColor: "#0a0a0a",
  server: {
    url: "https://connect-encrypted-chat.lovable.app/app",
    androidScheme: "https",
    cleartext: false,
  },
};

export default config;
