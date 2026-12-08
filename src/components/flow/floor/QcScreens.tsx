import type { Ctx } from './FloorApp';
export default function QcScreens({ ctx }: { ctx: Ctx }) { return <div>{ctx.d.person.name}</div>; }
