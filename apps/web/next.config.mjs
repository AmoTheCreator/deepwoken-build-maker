/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone",
  transpilePackages: ["@deepwoken/shared"],
};

export default nextConfig;
