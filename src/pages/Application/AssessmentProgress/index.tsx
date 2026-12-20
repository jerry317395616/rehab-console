import { FundOutlined, ReloadOutlined } from '@ant-design/icons';
import { Alert, Button, Drawer, Modal, Space, Spin } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import { get, post } from '../ChargeCatalog/service';
import { type Bound, checked, type Dataset, type Series } from './model';
import { Analysis } from './Panel';
import { Sheet } from './Sheet';

const api = 'assessment_progress';
type Props = {
  bound: Bound;
  summary?: (text: string) => void;
  disabled?: boolean;
  label?: string;
  tab?: string;
  selected?: string;
};
export function ProgressButton(props: Props) {
  const [opened, show] = useState(false);
  return (
    <>
      <Button
        disabled={props.disabled}
        type="link"
        size="small"
        onClick={() => show(true)}
        icon={props.bound.anchor ? undefined : <FundOutlined aria-hidden />}
      >
        {props.label || '疗效分析'}
      </Button>
      {opened && (
        <ProgressDrawer
          {...props}
          key={JSON.stringify(props.bound)}
          close={() => show(false)}
        />
      )}
    </>
  );
}

function printPage(sheet: HTMLElement) {
  const frame = document.createElement('iframe');
  frame.title = '疗效分析报告打印';
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0';
  document.body.appendChild(frame);
  const doc = frame.contentDocument,
    win = frame.contentWindow;
  if (!doc || !win) {
    frame.remove();
    throw Error('打印窗口不可用');
  }
  doc.title = '康复疗效分析报告';
  doc.body.appendChild(sheet.cloneNode(true));
  win.addEventListener('afterprint', () => frame.remove(), { once: true });
  setTimeout(() => frame.remove(), 60000);
  win.focus();
  win.print();
}
export function ProgressDrawer({
  bound,
  close,
  summary,
  tab,
  selected,
}: Props & { close: () => void }) {
  const { key, patient, anchor, episode } = bound;
  const [data, set] = useState<Dataset>(),
    [choice, choose] = useState(''),
    [error, fail] = useState('');
  const [tick, reload] = useState(0),
    [busy, lock] = useState(false);
  const [print, preview] = useState<Series>(),
    [insert, quote] = useState<Series>();
  const sheet = useRef<HTMLDivElement>(null);
  const [notice, warn] = useState('');
  useEffect(() => {
    let live = true;
    set(undefined);
    fail('');
    warn('');
    preview(undefined);
    quote(undefined);
    const scope = { patient, key, anchor, episode };
    get<Dataset>(
      api,
      'view',
      Object.fromEntries(Object.entries(scope).filter(([, v]) => !!v)),
    )
      .then((raw) => {
        if (!live) return;
        const result = checked(raw, scope);
        set(result);
        choose(
          result.groups.find((g) =>
            g.points.some((r) => r.name === (selected || anchor)),
          )?.id ||
            result.groups[0]?.id ||
            '',
        );
      })
      .catch((e) => {
        if (live)
          fail(
            e instanceof Error && e.message.startsWith('无法核对患者')
              ? e.message
              : errorMessage(e),
          );
      });
    return () => {
      live = false;
    };
  }, [patient, key, anchor, episode, selected, tick]);
  const confirm = async (g: Series, printing: boolean) => {
    if (!data || busy) return;
    lock(true);
    warn('');
    try {
      const fresh = checked(
        printing
          ? await post<Dataset>(api, 'prepare', {
              ...bound,
              id: g.id,
              stamp: g.stamp,
              request_id: crypto.randomUUID(),
            })
          : await get<Dataset>(api, 'view', bound),
        bound,
      );
      const current = fresh.groups.find((v) => v.id === g.id);
      if (
        !current ||
        current.stamp !== g.stamp ||
        fresh.patient_name !== data.patient_name
      )
        throw Error('评估或授权发生变化，请关闭预览并重新加载。');
      if (printing) {
        if (!current.printable || !sheet.current)
          throw Error('无法核对打印权限或预览内容。');
        printPage(sheet.current);
      } else {
        summary?.(
          current.summary +
            '　来源 ' +
            current.points.map((r) => r.name).join('、'),
        );
        close();
      }
    } catch (e) {
      warn(
        e instanceof Error && e.message.startsWith('评估或授权')
          ? e.message
          : errorMessage(e),
      );
    } finally {
      lock(false);
    }
  };
  return (
    <Drawer
      title={anchor ? '历次评估与疗效对比' : '康复疗效分析'}
      size="100vw"
      open
      onClose={close}
      keyboard={!busy}
      closable={!busy}
      styles={{ body: { padding: 0 } }}
      extra={
        <Button
          icon={<ReloadOutlined aria-hidden />}
          disabled={busy}
          onClick={() => reload((n) => n + 1)}
        >
          重新载入
        </Button>
      }
    >
      {error ? (
        <Alert showIcon type="error" title={error} />
      ) : !data ? (
        <Spin fullscreen />
      ) : (
        <Analysis
          data={data}
          choice={choice}
          select={choose}
          busy={busy}
          tab={tab}
          preview={(g) => {
            warn('');
            preview(g);
          }}
          summary={
            summary
              ? (g) => {
                  warn('');
                  quote(g);
                }
              : undefined
          }
        />
      )}
      {print && data && (
        <Modal
          title="疗效分析报告 · A4 预览"
          open
          width={850}
          onCancel={() => preview(undefined)}
          onOk={() => confirm(print, true)}
          okText="打印 / 另存为 PDF"
          cancelText="关闭"
          confirmLoading={busy}
          closable={!busy}
          keyboard={!busy}
          mask={{ closable: false }}
          cancelButtonProps={{ disabled: busy }}
          okButtonProps={{ disabled: !print.printable }}
        >
          <div ref={sheet}>
            <Sheet data={data} group={print} />
          </div>
          {!print.printable && (
            <Alert
              type="warning"
              showIcon
              title="仅供查看。打印需同时具备患者、就诊、来源评估和关联目标的打印权限。"
            />
          )}
          {notice && <Alert type="error" title={notice} />}
        </Modal>
      )}
      {insert && summary && (
        <Modal
          open
          title="将评估摘要追加至本疗程小结？"
          okText="确认追加"
          cancelText="取消"
          confirmLoading={busy}
          onOk={() => confirm(insert, false)}
          onCancel={() => quote(undefined)}
          keyboard={!busy}
          closable={!busy}
          mask={{ closable: false }}
          cancelButtonProps={{ disabled: busy }}
        >
          <p>
            患者编号 {patient} · {episode}
          </p>
          <p>{insert.summary}</p>
          <small>
            保留原有内容，追加至「疗效与当前功能」。请核对后手动保存。
          </small>
          {notice && <Alert type="error" title={notice} />}
        </Modal>
      )}
    </Drawer>
  );
}
