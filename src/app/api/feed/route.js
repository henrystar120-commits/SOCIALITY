// Compatibility endpoint for clients of the standalone V1 feed API.
// It delegates to SOCIALITY's established posts feed and its sociality_* schema.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export { GET } from "../posts/route.js";
