export const API_VERSION = 1;

export const healthResponseSchema = {
  type: "object",
  additionalProperties: false,
  required: ["status", "service", "version"],
  properties: {
    status: { type: "string", const: "ok" },
    service: { type: "string", const: "portfolio-api" },
    version: { type: "integer", const: API_VERSION },
  },
};
