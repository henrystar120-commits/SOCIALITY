import {db,json,logoutSession,expiredCookie} from "../../../../lib/server/sociality.js";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export async function POST(request) {
  try {
    await db(c=>logoutSession(request,c));
    return json({ok:true},200,{"Set-Cookie":expiredCookie()});
  } catch(e) {
    console.error("LOGOUT",e?.message);
    return json({ok:false,error:"Déconnexion indisponible."},503,{"Set-Cookie":expiredCookie()});
  }
}