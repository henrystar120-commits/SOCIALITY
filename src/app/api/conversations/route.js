import {db,json,currentUser} from "../../../lib/server/sociality.js";
export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    return await db(async c=>{
      const u=await currentUser(request,c);
      if(!u) return json({ok:false,error:"Connexion requise."},401);
      const r=await c.query(
        `SELECT co.id,co.conversation_type,co.created_at,
          (SELECT json_agg(json_build_object(
            'id',x.id,'username',x.username,'displayName',x.display_name,'avatarUrl',x.avatar_url))
           FROM sociality_conversation_members cm
           JOIN sociality_users x ON x.id=cm.user_id
           WHERE cm.conversation_id=co.id AND cm.user_id<>$1) AS participants,
          (SELECT json_build_object('id',m.id,'content',m.content,'senderId',m.sender_id,'createdAt',m.created_at)
           FROM sociality_messages m WHERE m.conversation_id=co.id
           ORDER BY m.created_at DESC LIMIT 1) AS last_message
         FROM sociality_conversations co
         JOIN sociality_conversation_members mine ON mine.conversation_id=co.id
         WHERE mine.user_id=$1 ORDER BY co.created_at DESC LIMIT 100`,
        [u.id]);
      return json({ok:true,conversations:r.rows});
    });
  } catch(e) { console.error("CONVERSATIONS",e?.message); return json({ok:false,error:"Conversations indisponibles."},503); }
}

export async function POST(request) {
  try {
    const b=await request.json();
    const username=String(b.username||"").trim().toLowerCase();
    if(!username) return json({ok:false,error:"Pseudo requis."},400);

    return await db(async c=>{
      const u=await currentUser(request,c);
      if(!u) return json({ok:false,error:"Connexion requise."},401);
      const t=await c.query("SELECT id FROM sociality_users WHERE LOWER(username)=$1 AND status='active'",[username]);
      if(!t.rows.length) return json({ok:false,error:"Utilisateur introuvable."},404);
      const other=t.rows[0].id;
      if(other===u.id) return json({ok:false,error:"Conversation impossible."},400);

      const existing=await c.query(
        `SELECT a.conversation_id AS id
         FROM sociality_conversation_members a
         JOIN sociality_conversation_members b ON b.conversation_id=a.conversation_id
         JOIN sociality_conversations co ON co.id=a.conversation_id
         WHERE a.user_id=$1 AND b.user_id=$2 AND co.conversation_type='direct'
         LIMIT 1`,[u.id,other]);
      if(existing.rows.length) return json({ok:true,conversationId:existing.rows[0].id,existing:true});

      await c.query("BEGIN");
      try {
        const id=crypto.randomUUID();
        await c.query("INSERT INTO sociality_conversations(id,conversation_type) VALUES($1,'direct')",[id]);
        await c.query("INSERT INTO sociality_conversation_members(conversation_id,user_id) VALUES($1,$2),($1,$3)",[id,u.id,other]);
        await c.query("COMMIT");
        return json({ok:true,conversationId:id,existing:false},201);
      } catch(e) { await c.query("ROLLBACK"); throw e; }
    });
  } catch(e) { console.error("CONVERSATION_CREATE",e?.message); return json({ok:false,error:"Création de conversation impossible."},503); }
}