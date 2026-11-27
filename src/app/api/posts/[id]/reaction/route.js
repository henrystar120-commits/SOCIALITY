import {db,json,currentUser} from "../../../../../lib/server/sociality.js";
export const dynamic = "force-dynamic";

export async function POST(request,context) {
  try {
    const {id}=await context.params;
    const b=await request.json();
    const reaction=String(b.reaction||"like");
    if(!["like","love","haha","wow","sad","angry"].includes(reaction))
      return json({ok:false,error:"Réaction invalide."},400);

    return await db(async c=>{
      const u=await currentUser(request,c);
      if(!u) return json({ok:false,error:"Connexion requise."},401);
      const p=await c.query("SELECT id FROM sociality_posts WHERE id=$1 AND status='published'",[id]);
      if(!p.rows.length) return json({ok:false,error:"Publication introuvable."},404);

      await c.query(`CREATE UNIQUE INDEX IF NOT EXISTS sociality_reactions_post_user_uq
        ON sociality_reactions(post_id,user_id)`);

      const old=await c.query("SELECT reaction FROM sociality_reactions WHERE post_id=$1 AND user_id=$2",[id,u.id]);
      if(old.rows[0]?.reaction===reaction) {
        await c.query("DELETE FROM sociality_reactions WHERE post_id=$1 AND user_id=$2",[id,u.id]);
        return json({ok:true,active:false});
      }
      await c.query(
        `INSERT INTO sociality_reactions(post_id,user_id,reaction)
         VALUES($1,$2,$3) ON CONFLICT(post_id,user_id)
         DO UPDATE SET reaction=EXCLUDED.reaction,created_at=NOW()`,
        [id,u.id,reaction]);
      return json({ok:true,active:true,reaction});
    });
  } catch(e) { return json({ok:false,error:"Réaction impossible."},503); }
}