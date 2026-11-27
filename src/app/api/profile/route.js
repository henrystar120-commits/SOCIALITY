import {db,json,currentUser,safeUser} from "../../../lib/server/sociality.js";
export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    return await db(async c=>{
      const u=await currentUser(request,c);
      return u ? json({ok:true,user:safeUser(u)}) : json({ok:false,error:"Connexion requise."},401);
    });
  } catch(e) { return json({ok:false,error:"Profil indisponible."},503); }
}

export async function PATCH(request) {
  try {
    const b=await request.json();
    return await db(async c=>{
      const u=await currentUser(request,c);
      if(!u) return json({ok:false,error:"Connexion requise."},401);
      const name=b.displayName===undefined?u.display_name:String(b.displayName).trim();
      const bio=b.bio===undefined?u.bio:String(b.bio).trim();
      const username=b.username===undefined?u.username:String(b.username).trim().toLowerCase();
      if(!name||name.length>60||bio.length>500||!/^[a-z0-9_.]{3,24}$/.test(username||""))
        return json({ok:false,error:"Profil invalide."},400);
      const r=await c.query(
        `UPDATE sociality_users SET display_name=$1,bio=$2,username=$3,updated_at=NOW()
         WHERE id=$4 RETURNING id,email,username,display_name,avatar_url,bio,role,status,created_at`,
        [name,bio,username,u.id]);
      return json({ok:true,user:safeUser(r.rows[0])});
    });
  } catch(e) {
    if(e?.code==="23505") return json({ok:false,error:"Pseudo déjà utilisé."},409);
    return json({ok:false,error:"Modification impossible."},503);
  }
}