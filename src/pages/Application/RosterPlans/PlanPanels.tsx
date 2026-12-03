import { Steps, Tabs, type TabsProps } from 'antd';
import { useEffect, useRef } from 'react';
import wizard from './PlanWizard.module.css';

const stages = [
  { key: 'basic', title: '基本信息' },
  { key: 'people', title: '适用人员' },
  { key: 'slots', title: '每周班次' },
];

export default function PlanPanels({
  create,
  activeKey,
  onChange,
  items,
  ...rest
}: TabsProps & { create: boolean }) {
  const stage = stages.findIndex((item) => item.key === activeKey);
  const panel = useRef<HTMLElement>(null);
  const previous = useRef(activeKey);
  useEffect(() => {
    if (create && previous.current !== activeKey) {
      panel.current?.focus({ preventScroll: true });
      const body = panel.current?.closest('.ant-drawer-body');
      if (body) body.scrollTop = 0;
    }
    previous.current = activeKey;
  }, [activeKey, create]);

  if (!create)
    return (
      <Tabs {...rest} activeKey={activeKey} onChange={onChange} items={items} />
    );
  return (
    <>
      <nav aria-label="创建排班计划进度">
        <Steps
          className={wizard.steps}
          size="small"
          responsive={false}
          current={stage}
          items={stages}
        />
      </nav>
      <section
        className={wizard.stage}
        ref={panel}
        tabIndex={-1}
        aria-label={stages[stage]?.title}
      >
        {/* Keep the identity fields registered so final submission includes their date transform and validation. */}
        <div className={wizard.stage} hidden={activeKey !== 'basic'}>
          {items?.find((item) => item.key === 'basic')?.children}
        </div>
        {activeKey !== 'basic' &&
          items?.find((item) => item.key === activeKey)?.children}
      </section>
    </>
  );
}
