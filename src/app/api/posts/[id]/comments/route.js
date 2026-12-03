export const runtime = "nodejs";
import {db,json,currentUser} from "../../../../../lib/server/sociality.js";
export const dynamic = "force-dynamic";

export async function GET(request,context) {
  try {
    const {id}=await context.params;
    return await db(async c=>{
      const r=await c.query(
        `SELECT x.id,x.post_id,x.author_id,x.content,x.created_at,
          u.username,u.display_name,u.avatar_url
         FROM sociality_comments x JOIN sociality_users u ON u.id=x.author_id
         WHERE x.post_id=$1 AND u.status='active'
         ORDER BY x.created_at ASC LIMIT 100`,[id]);
      return json({ok:true,comments:r.rows});
    });
  } catch(e) { return json({ok:false,error:"Commentaires indisponibles."},503); }
}

export async function POST(request,context) {
  try {
    const {id}=await context.params;
    const b=await request.json();
    const content=String(b.content||"").trim();
    if(!content||content.length>2000) return json({ok:false,error:"Commentaire invalide."},400);
    return await db(async c=>{
      const u=await currentUser(request,c);
      if(!u) return json({ok:false,error:"Connexion requise."},401);
      const p=await c.query("SELECT id FROM sociality_posts WHERE id=$1 AND status='published'",[id]);
      if(!p.rows.length) return json({ok:false,error:"Publication introuvable."},404);
      const r=await c.query(
        `INSERT INTO sociality_comments(id,post_id,author_id,content)
         VALUES($1,$2,$3,$4) RETURNING *`,
        [crypto.randomUUID(),id,u.id,content]);
      return json({ok:true,comment:r.rows[0]},201);
    });
  } catch(e) { return json({ok:false,error:"Commentaire impossible."},503); }
}