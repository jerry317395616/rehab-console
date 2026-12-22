import { FileSearchOutlined, ReloadOutlined } from '@ant-design/icons';
import { ProCard } from '@ant-design/pro-components';
import {
  Alert,
  Button,
  Drawer,
  Empty,
  Flex,
  Spin,
  Tag,
  Typography,
} from 'antd';
import { lazy, Suspense, useEffect, useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import {
  myPendingReviews,
  type PendingScale,
  type Version,
  version,
} from '../ScaleBank/service';

const ScaleReview = lazy(() => import('../ScaleBank/ScaleReview'));
const title = '待我审核的量表';

export default function ScaleReviewInbox({ disabled }: { disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const [revision, reload] = useState(0);
  const [items, setItems] = useState<PendingScale[]>();
  const [error, setError] = useState('');
  const [detail, setDetail] = useState<Version>();
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState('');
  const [warning, setWarning] = useState('');
  const refresh = () => reload((n) => n + 1);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError('');
    myPendingReviews()
      .then(
        (result) => {
          if (!current) return;
          setItems(result?.eligible ? result.items : undefined);
          if (!result?.eligible) setOpen(false);
        },
        (e) => {
          if (!current) return;
          setItems(undefined);
          setError(errorMessage(e));
        },
      )
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [revision]);

  async function inspect(row: PendingScale) {
    setSelected(row.name);
    setWarning('');
    try {
      const result = await version(row.name);
      if (
        !result.can_review ||
        result.profile.status !== 'Pending Review' ||
        result.profile.name !== row.name ||
        result.profile.version !== row.version ||
        result.profile.modified !== row.modified
      ) {
        setWarning('审核任务已变更，请核对最新列表。');
        refresh();
        return;
      }
      setDetail(result);
    } catch (e) {
      setWarning(errorMessage(e));
      refresh();
    } finally {
      setSelected('');
    }
  }
  function back() {
    setDetail(undefined);
    refresh();
  }
  if (!items && !error && !open) return null;
  const reviewing = !!detail || !!selected;
  return (
    <>
      <Button
        type="text"
        icon={<FileSearchOutlined aria-hidden />}
        disabled={disabled}
        onClick={() => {
          setWarning('');
          setOpen(true);
          refresh();
        }}
      >
        {title}
        {!!items?.length && <Tag color="orange">{items.length}</Tag>}
      </Button>
      <Drawer
        open={open}
        title={title}
        size={detail ? 'min(1080px,100vw)' : 'min(660px,100vw)'}
        onClose={() => setOpen(false)}
        closable={!reviewing}
        keyboard={!reviewing}
        mask={{ closable: !reviewing }}
        extra={
          !detail && (
            <Button
              icon={<ReloadOutlined aria-hidden />}
              disabled={reviewing}
              loading={loading}
              onClick={() => {
                setWarning('');
                refresh();
              }}
            >
              刷新
            </Button>
          )
        }
      >
        {detail ? (
          <Suspense fallback={<Spin />}>
            <ScaleReview
              key={detail.profile.name}
              detail={detail}
              onChange={back}
              onBack={back}
            />
          </Suspense>
        ) : (
          <Flex vertical gap={12}>
            {warning && <Alert type="warning" showIcon title={warning} />}
            {error ? (
              <Alert type="error" showIcon title={error} />
            ) : loading ? (
              <Spin />
            ) : !items?.length ? (
              <Empty description="暂无待我审核的量表" />
            ) : (
              items.map((row) => (
                <ProCard key={row.name} variant="outlined" size="small">
                  <Flex gap={12} wrap align="center" justify="space-between">
                    <Flex
                      vertical
                      gap={6}
                      style={{ minWidth: 0, flex: '1 1 280px' }}
                    >
                      <Typography.Text
                        strong
                        style={{ overflowWrap: 'anywhere' }}
                      >
                        {row.title}
                      </Typography.Text>
                      <Typography.Text type="secondary">
                        <Tag color="gold">V{row.version}</Tag>送审时间{' '}
                        {row.modified.slice(0, 16)}
                      </Typography.Text>
                    </Flex>
                    <Button
                      type="primary"
                      disabled={reviewing}
                      loading={selected === row.name}
                      onClick={() => inspect(row)}
                    >
                      查看并审核
                    </Button>
                  </Flex>
                </ProCard>
              ))
            )}
          </Flex>
        )}
      </Drawer>
    </>
  );
}
