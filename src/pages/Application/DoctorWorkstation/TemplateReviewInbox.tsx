import { FileDoneOutlined } from '@ant-design/icons';
import { Button, Drawer, Spin, Tag } from 'antd';
import { lazy, Suspense, useEffect, useState } from 'react';
import { directory } from '../MedicalTemplates/service';

const Templates = lazy(() => import('../MedicalTemplates'));
const title = '待我审核的病历模板';

export default function TemplateReviewInbox({
  disabled,
}: {
  disabled: boolean;
}) {
  const [open, show] = useState(false);
  const [count, setCount] = useState<number>();
  useEffect(() => {
    if (open) return;
    let active = true;
    directory({ view: 'review', page: 1, page_size: 1 }).then(
      (result) => {
        if (active) setCount(result.total);
      },
      () => {
        if (active) setCount(undefined);
      },
    );
    return () => {
      active = false;
    };
  }, [open]);
  return (
    <>
      <Button
        type="text"
        aria-label={title}
        disabled={disabled}
        icon={<FileDoneOutlined aria-hidden />}
        onClick={() => show(true)}
      >
        {title}
        {!!count && <Tag color="orange">{count}</Tag>}
      </Button>
      {open && (
        <Drawer
          title={title}
          open
          size="min(1360px, 100vw)"
          mask={{ closable: false }}
          onClose={() => show(false)}
        >
          <Suspense fallback={<Spin />}>
            <Templates reviewOnly />
          </Suspense>
        </Drawer>
      )}
    </>
  );
}
