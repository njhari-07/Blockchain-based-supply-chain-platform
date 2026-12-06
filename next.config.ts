import type { NextConfig } from "next";

const config: NextConfig = {
  devIndicators: false,
  allowedDevOrigins: [
    "127.0.0.1",
    ...(process.env.TRACE_DEV_HOSTS ?? "").split(",").filter(Boolean),
  ],
};

export default config;
