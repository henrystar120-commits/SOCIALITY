import {db,json,currentUser} from "../../../../../lib/server/sociality.js";
export const dynamic = "force-dynamic";

export async function GET(request,context) {
  try {
    const {id}=await context.params;
    return await db(async c=>{
      const u=await currentUser(request,c);
      if(!u) return json({ok:false,error:"Connexion requise."},401);
      const member=await c.query(
        "SELECT 1 FROM sociality_conversation_members WHERE conversation_id=$1 AND user_id=$2",
        [id,u.id]);
      if(!member.rows.length) return json({ok:false,error:"Accès refusé."},403);
      const r=await c.query(
        `SELECT id,conversation_id,sender_id,content,media_id,created_at
         FROM sociality_messages WHERE conversation_id=$1
         ORDER BY created_at DESC LIMIT 100`,[id]);
      return json({ok:true,messages:r.rows.reverse()});
    });
  } catch(e) { return json({ok:false,error:"Messages indisponibles."},503); }
}

export async function POST(request,context) {
  try {
    const {id}=await context.params;
    const b=await request.json();
    const content=String(b.content||"").trim();
    if(!content||content.length>4000) return json({ok:false,error:"Message invalide."},400);
    return await db(async c=>{
      const u=await currentUser(request,c);
      if(!u) return json({ok:false,error:"Connexion requise."},401);
      const member=await c.query(
        "SELECT 1 FROM sociality_conversation_members WHERE conversation_id=$1 AND user_id=$2",
        [id,u.id]);
      if(!member.rows.length) return json({ok:false,error:"Accès refusé."},403);
      const r=await c.query(
        `INSERT INTO sociality_messages(id,conversation_id,sender_id,content)
         VALUES($1,$2,$3,$4) RETURNING id,conversation_id,sender_id,content,created_at`,
        [crypto.randomUUID(),id,u.id,content]);
      return json({ok:true,message:r.rows[0]},201);
    });
  } catch(e) { return json({ok:false,error:"Envoi impossible."},503); }
}