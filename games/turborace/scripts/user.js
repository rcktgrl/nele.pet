import { currentUser } from '../../scripts/account.js';

let currentArcadeUser={ user_id:null, name:'Anonymous' };

export function getArcadeUser(){ return currentArcadeUser; }

export function sanitizeUserId(raw){
  const value=String(raw||'').trim();
  return value||null;
}

export function sanitizeLeaderboardName(raw){
  const cleaned=String(raw||'').trim().replace(/\s+/g,' ').slice(0,24);
  return cleaned||'Anonymous';
}

export async function loadArcadeUser(){
  const user=currentUser();
  currentArcadeUser={ user_id:user?user.user_id:null, name:sanitizeLeaderboardName(user?.name) };
  return currentArcadeUser;
}
