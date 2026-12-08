import type { Ctx } from './FloorApp';
export default function StockScreens({ ctx }: { ctx: Ctx }) { return <div>{ctx.d.person.name}</div>; }
