import { renderSunwrapOgImage } from "@/lib/og-card";

export const alt =
  "Sunwrap sunlit keepsake envelope for Maya from Elena holding GLDx worth $50 with a golden Gift-Safe seal";

export const size = {
  width: 1200,
  height: 630,
};

export const contentType = "image/png";

export default async function OpenGraphImage() {
  return renderSunwrapOgImage();
}
