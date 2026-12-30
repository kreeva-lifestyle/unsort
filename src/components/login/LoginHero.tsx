// The brand panel on the left of the desktop sign-in page (hidden on phones). Moved out of Login.tsx, 30 Dec 2026.
import { T } from '../../lib/theme';

export default function LoginHero() {
  return (
    <div className="login-hero" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 32 }}>
        <div style={{ width: 44, height: 44, borderRadius: 12, background: `linear-gradient(135deg, ${T.ac}, ${T.bl})`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: T.sora, fontWeight: 800, fontSize: 22, color: '#fff', boxShadow: `0 10px 30px ${T.ac55}`, flexShrink: 0 }}>D</div>
        <div>
          <div style={{ fontFamily: T.sora, fontSize: 22, fontWeight: 700, color: T.tx, letterSpacing: -0.4 }}>DailyOffice</div>
          <div style={{ fontSize: 11, color: T.tx3, fontFamily: T.mono, marginTop: 2 }}>Your Workspace, Simplified</div>
        </div>
      </div>
      <h1 style={{ fontFamily: T.sora, fontSize: 42, fontWeight: 700, color: T.tx, letterSpacing: -1, lineHeight: 1.05, maxWidth: 520, margin: 0 }}>
        One app for<br /><span style={{ background: `linear-gradient(135deg, ${T.ac2}, ${T.bl})`, WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>every counter.</span>
      </h1>
      <p style={{ fontSize: 14, color: T.tx2, lineHeight: 1.6, marginTop: 18, maxWidth: 480 }}>
        Inventory, billing, packing, cash — all in one place. Built for garment businesses that move fast.
      </p>
    </div>
  );
}
