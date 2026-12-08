import type { Ctx } from './FloorApp';
export default function CutScreens({ ctx }: { ctx: Ctx }) { return <div>{ctx.d.person.name}</div>; }
