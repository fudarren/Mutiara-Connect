import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Mutiara Connect",
    short_name: "Mutiara",
    start_url: "/",
    display: "standalone",
    theme_color: "#087b84",
    background_color: "#ffffff",
    icons: [{ src: "/Mutiara-Connect-Logo.png", type: "image/png" }],
  };
}
