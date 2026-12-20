// Supabase 접속 정보 (브라우저 공개용)
// publishable 키는 브라우저에 넣도록 만들어진 공개 키입니다. 모든 테이블에 RLS가 켜져 있어
// 이 키로는 읽기만 가능하고 쓰기·수정·삭제는 막혀 있습니다. (secret 키는 절대 여기에 넣지 마세요.)
window.DASHBOARD_CONFIG = {
  supabaseUrl: 'https://bjfrbukpbyusczyokltu.supabase.co',
  supabaseKey: 'sb_publishable_yNujHChOGWhj9jsotbgZFA_YeKerOpa',
};
