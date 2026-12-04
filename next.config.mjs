/** @type {import('next').NextConfig} */
// mppx and stripe run as plain Node packages on the server; bundling mppx trips over its optional MCP import.
const nextConfig = { reactStrictMode: true, serverExternalPackages: ["mppx", "stripe", "viem"] };
export default nextConfig;
