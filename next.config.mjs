import withLess from "next-with-less";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants.js";

export default (phase) => withLess({
  reactStrictMode: true,
  lessLoaderOptions: {},
  distDir: process.env.COLORS_NEXT_DIST_DIR || (phase === PHASE_DEVELOPMENT_SERVER ? ".next-dev" : ".next"),
});
