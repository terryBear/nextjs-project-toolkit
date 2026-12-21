const config = {
  poweredByHeader: false,
  reactStrictMode: true,
  ...(process.env.BUILD_CONTAINER === "1" ? { output: "standalone" } : {}),
};
export default config;
