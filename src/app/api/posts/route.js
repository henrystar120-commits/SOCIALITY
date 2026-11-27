import {db,json,currentUser} from "../../../lib/server/sociality.js";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return await db(async c=>{
      const r=await c.query(
        `SELECT p.id,p.author_id,p.content,p.post_type,p.visibility,p.created_at,
          u.username,u.display_name,u.avatar_url,
          (SELECT COUNT(*) FROM sociality_reactions x WHERE x.post_id=p.id)::int AS reactions_count,
          (SELECT COUNT(*) FROM sociality_comments x WHERE x.post_id=p.id)::int AS comments_count
         FROM sociality_posts p JOIN sociality_users u ON u.id=p.author_id
         WHERE p.status='published' AND p.visibility='public' AND u.status='active'
         ORDER BY p.created_at DESC LIMIT 50`);
      return json({ok:true,posts:r.rows});
    });
  } catch(e) { return json({ok:false,error:"Publications indisponibles."},503); }
}

export async function POST(request) {
  try {
    const b=await request.json();
    const content=String(b.content||"").trim();
    if(!content||content.length>5000) return json({ok:false,error:"Publication invalide."},400);
    return await db(async c=>{
      const u=await currentUser(request,c);
      if(!u) return json({ok:false,error:"Connexion requise."},401);
      const r=await c.query(
        `INSERT INTO sociality_posts(id,author_id,content,post_type,visibility,status)
         VALUES($1,$2,$3,'post','public','published')
         RETURNING id,author_id,content,post_type,visibility,status,created_at`,
        [crypto.randomUUID(),u.id,content]);
      return json({ok:true,post:r.rows[0]},201);
    });
  } catch(e) { return json({ok:false,error:"Publication impossible."},503); }
}