import {db,json,currentUser} from "../../../lib/server/sociality.js";
export const dynamic = "force-dynamic";

export async function POST(request) {
  try {
    const b=await request.json();
    const username=String(b.username||"").trim().toLowerCase();
    const action=b.action==="unfollow"?"unfollow":"follow";
    if(!username) return json({ok:false,error:"Pseudo requis."},400);

    return await db(async c=>{
      const u=await currentUser(request,c);
      if(!u) return json({ok:false,error:"Connexion requise."},401);
      const r=await c.query("SELECT id FROM sociality_users WHERE LOWER(username)=$1 AND status='active'",[username]);
      if(!r.rows.length) return json({ok:false,error:"Utilisateur introuvable."},404);
      const target=r.rows[0].id;
      if(target===u.id) return json({ok:false,error:"Action impossible."},400);

      await c.query(`CREATE UNIQUE INDEX IF NOT EXISTS sociality_follows_pair_uq
        ON sociality_follows(follower_id,following_id)`);

      if(action==="unfollow") {
        await c.query("DELETE FROM sociality_follows WHERE follower_id=$1 AND following_id=$2",[u.id,target]);
        return json({ok:true,following:false});
      }
      await c.query("INSERT INTO sociality_follows(follower_id,following_id) VALUES($1,$2) ON CONFLICT DO NOTHING",[u.id,target]);
      return json({ok:true,following:true});
    });
  } catch(e) { return json({ok:false,error:"Abonnement impossible."},503); }
}