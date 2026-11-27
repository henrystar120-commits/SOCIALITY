import {db,json,currentUser} from "../../../lib/server/sociality.js";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return await db(async c=>{
      const r=await c.query(
        `SELECT s.id,s.author_id,s.content,s.created_at,s.expires_at,
          u.username,u.display_name,u.avatar_url
         FROM sociality_stories s JOIN sociality_users u ON u.id=s.author_id
         WHERE s.expires_at>NOW() AND u.status='active'
         ORDER BY s.created_at DESC LIMIT 100`);
      return json({ok:true,stories:r.rows});
    });
  } catch(e) { return json({ok:false,error:"Stories indisponibles."},503); }
}

export async function POST(request) {
  try {
    const b=await request.json();
    const content=String(b.content||"").trim();
    if(!content||content.length>500) return json({ok:false,error:"Story invalide."},400);
    return await db(async c=>{
      const u=await currentUser(request,c);
      if(!u) return json({ok:false,error:"Connexion requise."},401);
      const r=await c.query(
        `INSERT INTO sociality_stories(id,author_id,content)
         VALUES($1,$2,$3) RETURNING id,author_id,content,created_at,expires_at`,
        [crypto.randomUUID(),u.id,content]);
      return json({ok:true,story:r.rows[0]},201);
    });
  } catch(e) { return json({ok:false,error:"Création impossible."},503); }
}