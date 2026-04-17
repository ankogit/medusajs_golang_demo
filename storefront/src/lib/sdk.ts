import Medusa from "@medusajs/js-sdk";

const baseUrl = import.meta.env.VITE_MEDUSA_URL || "http://localhost:9000";

export const publishableKey =
  import.meta.env.VITE_MEDUSA_PUBLISHABLE_KEY || "";

export const gatewayUrl =
  import.meta.env.VITE_GATEWAY_URL || "http://localhost:8080";

export const sdk = new Medusa({
  baseUrl,
  publishableKey,
  auth: {
    type: "jwt",
    jwtTokenStorageMethod: "local",
    jwtTokenStorageKey: "mvp_medusa_jwt",
  },
});
