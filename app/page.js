import Link from 'next/link';

import { getServerAuthSession } from '../lib/auth.mjs';
import Workbench from './workbench.js';

const landingRoles = [
  { name: '唱反调者', colorClass: 'contrarian' },
  { name: '第一性原理者', colorClass: 'firstPrinciples' },
  { name: '扩张主义者', colorClass: 'expansionist' },
  { name: '局外人', colorClass: 'outsider' },
];

export default async function HomePage() {
  const session = await getServerAuthSession();

  if (!session?.user?.id) {
    return (
      <main className="landingShell">
        <section className="landingHero" aria-labelledby="landing-title">
          <p className="landingBrand">AI 会议</p>
          <h1 id="landing-title">让四个对手，帮你把一件事想透。</h1>
          <p className="landingLead">
            唱反调者挑漏洞、第一性原理者拆假设、扩张主义者找机会、局外人问你想当然的地方。
            你提问，他们各自独立思考，绝不互相附和。
          </p>

          <div className="landingSteps" aria-label="使用步骤">
            <div>
              <span>1</span>
              <p>抛出你的问题或想法</p>
            </div>
            <div>
              <span>2</span>
              <p>四个视角各自独立给出判断</p>
            </div>
            <div>
              <span>3</span>
              <p>秘书把讨论整理成纪要，你来拍板</p>
            </div>
          </div>

          <div className="landingActions">
            <Link className="primaryButton" href="/login">开始使用</Link>
            <a className="secondaryButton" href="#roles">了解角色</a>
          </div>

          <div id="roles" className="landingRoleStrip" aria-label="角色">
            {landingRoles.map((role) => (
              <span key={role.name} className={role.colorClass}>
                <i aria-hidden="true" />
                {role.name}
              </span>
            ))}
          </div>
        </section>
      </main>
    );
  }

  return (
    <Workbench
      user={{
        email: session.user.email,
        role: session.user.role,
      }}
    />
  );
}
