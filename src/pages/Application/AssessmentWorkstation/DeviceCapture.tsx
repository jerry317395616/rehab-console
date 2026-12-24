import { ApiOutlined, ReloadOutlined } from '@ant-design/icons';
import { ProCard } from '@ant-design/pro-components';
import {
  Alert,
  App,
  Button,
  Checkbox,
  Collapse,
  Empty,
  Input,
  Modal,
  QRCode,
  Select,
  Space,
  Spin,
  Tag,
  Typography,
} from 'antd';
import { useEffect, useRef, useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import { get, post } from '../ChargeCatalog/service';
import ui from './capture.module.css';
import { visitCaption, type Workspace } from './service';

const labels = {
  idle: '设备采集',
  open: '等待设备',
  received: '设备结果待核对',
  isolated: '采集异常',
  adopt: '设备记录',
  cancel: '设备采集',
};
export type CaptureStage = keyof typeof labels;
export function pendingCapture(status?: CaptureStage) {
  return !!status && ['open', 'received', 'isolated'].includes(status);
}
type Metric = {
  source: string;
  label: string;
  unit: string;
  idx?: number;
  parameter?: string;
};
type Device = {
  value: string;
  label: string;
  code: string;
  protocol: string;
  firmware: string;
  approval: string;
  stamp: string;
  fields: Metric[];
};
type Entry = {
  status: CaptureStage;
  session?: string;
  title: string;
  device: string;
  protocol?: string;
  firmware?: string;
  approval?: string;
  record?: string;
  captured?: string;
  rows?: (Metric & { value: string })[];
  at: string;
  expires?: string;
  reason?: string;
  mode?: string;
};
type View = {
  version: string;
  modified: string;
  devices: Device[];
  timezone: string;
  blocked?: string;
  current?: Entry;
  history: Entry[];
};

function Readings({ entry }: { entry: Entry }) {
  return (
    <div>
      <div className={ui.meta}>
        {entry.title} · 协议 {entry.protocol} · 固件 {entry.firmware}
      </div>
      <p>
        原始记录号 {entry.record}　采集于 {entry.captured}
      </p>
      <div className={ui.grid}>
        {entry.rows?.map((r) => (
          <div key={r.source}>
            <span>{r.label}</span>
            <strong>
              {r.value} <small>{r.unit}</small>
            </strong>
            {r.idx ? (
              <div>
                第 {r.idx} 题 · {r.parameter}
              </div>
            ) : (
              <span>仅供参考</span>
            )}
          </div>
        ))}
      </div>
      <p>映射依据　{entry.approval}</p>
    </div>
  );
}

function CapturePanel({
  data,
  close,
}: {
  data: Workspace;
  close: (refresh: boolean) => void;
}) {
  const { message } = App.useApp();
  const { task, identity, capture_status } = data;
  const [view, setView] = useState<View>();
  const [error, fail] = useState('');
  const [rev, reload] = useState(0);
  const [busy, lock] = useState(false);
  const [reading, load] = useState(true);
  const [selected, select] = useState<string>();
  const [checked, confirm] = useState(false);
  const [ending, end] = useState(false);
  const [reason, write] = useState('');
  const [changed, mark] = useState(false);
  const serial = useRef(0);
  const inFlight = useRef(false);
  const version = useRef('');
  useEffect(() => {
    let timer = 0;
    const id = ++serial.current;
    const read = async () => {
      try {
        const result = await get<View>('assessment_capture', 'status', {
          name: task.name,
        });
        if (id !== serial.current) return;
        if (!result?.version || !result.modified) throw new Error('status');
        if (version.current !== result.version) {
          version.current = result.version;
          confirm(false);
          end(false);
          write('');
        }
        setView(result);
        fail('');
        if (result.current?.status === 'open' && !result.blocked) {
          timer = window.setTimeout(() => {
            if (document.hidden) timer = window.setTimeout(read, 10000);
            else void read();
          }, 5000);
        }
      } catch (e) {
        if (id !== serial.current) return;
        setView(undefined);
        fail(errorMessage(e, '当前账号无法查看这项设备采集记录。'));
      } finally {
        if (id === serial.current) load(false);
      }
    };
    void read();
    return () => {
      serial.current++;
      window.clearTimeout(timer);
    };
  }, [task.name, rev]);
  const current = view?.current;
  const state = current?.status || 'idle';
  const pending = pendingCapture(state);
  const device = view?.devices.find((d) => d.stamp === selected);
  const stale = !!view && view.modified !== task.modified;
  const refresh = () => {
    confirm(false);
    load(true);
    reload((n) => n + 1);
  };
  const leave = () => {
    if (!inFlight.current)
      close(changed || stale || !!(view && state !== capture_status));
  };
  const act = async (action: 'open' | 'cancel' | 'adopt') => {
    if (!view || inFlight.current || reading || stale) return;
    serial.current++;
    inFlight.current = true;
    lock(true);
    fail('');
    try {
      const receipt = await post<{ status: CaptureStage }>(
        'assessment_capture',
        'handle',
        {
          name: task.name,
          action,
          version: view.version,
          confirmed: true,
          request_id: crypto.randomUUID(),
          ...(action === 'open'
            ? { device: device?.value, stamp: device?.stamp }
            : {}),
          ...(action === 'cancel' ? { reason: reason.trim() } : {}),
        },
      );
      if (receipt?.status !== action) throw new Error('receipt');
      if (action === 'open') {
        mark(true);
        refresh();
        select(undefined);
      } else {
        message.success(
          action === 'cancel'
            ? '已结束接收，未采纳数据'
            : current?.rows?.some((r) => r.idx)
              ? '已写入评分草稿，请继续核对并补全评估记录。'
              : '已保留为参考记录，评分未变更。',
        );
        close(true);
      }
    } catch (e) {
      mark(true);
      confirm(false);
      const detail = errorMessage(e);
      fail(
        detail.includes('操作失败')
          ? '未能确认办理结果，请刷新后核对设备是否占用、任务版本和网关授权。'
          : detail,
      );
    } finally {
      inFlight.current = false;
      lock(false);
    }
  };
  const canStart = !pending && !view?.blocked && !stale;
  const canAdopt = state === 'received' && !view?.blocked && !stale;
  return (
    <Modal
      open
      title={
        <Space>
          <ApiOutlined />
          评估设备采集
        </Space>
      }
      width={740}
      onCancel={leave}
      mask={{ closable: false }}
      closable={!busy}
      keyboard={!busy}
      styles={{ body: { maxHeight: '72dvh', overflowY: 'auto' } }}
      footer={
        <div className={ui.foot}>
          <Button
            icon={<ReloadOutlined aria-hidden />}
            disabled={busy || reading}
            onClick={refresh}
          >
            刷新
          </Button>
          <Button disabled={busy} onClick={leave}>
            {stale ? '关闭并重新载入' : '关闭'}
          </Button>
          {view && !stale && !error && (
            <>
              {ending ? (
                <>
                  <Button disabled={busy} onClick={() => end(false)}>
                    返回
                  </Button>
                  <Button
                    type="primary"
                    danger
                    loading={busy}
                    disabled={!reason.trim() || reading}
                    onClick={() => act('cancel')}
                  >
                    确认结束
                  </Button>
                </>
              ) : (
                <>
                  {pending && (
                    <Button
                      danger
                      disabled={busy || reading}
                      onClick={() => {
                        end(true);
                        confirm(false);
                      }}
                    >
                      {state === 'received' ? '不采纳' : '结束接收'}
                    </Button>
                  )}
                  {canStart && (
                    <Button
                      type="primary"
                      loading={busy}
                      disabled={!device || !checked || reading}
                      onClick={() => act('open')}
                    >
                      开始接收
                    </Button>
                  )}
                  {canAdopt && (
                    <Button
                      type="primary"
                      disabled={!checked || reading}
                      loading={busy}
                      onClick={() => act('adopt')}
                    >
                      {current?.rows?.some((r) => r.idx)
                        ? '采纳为评分草稿'
                        : '采纳为参考记录'}
                    </Button>
                  )}
                </>
              )}
            </>
          )}
        </div>
      }
    >
      <div className={ui.panel}>
        <div className={ui.band}>
          <Space wrap>
            <b>{identity.patient_name}</b>
            <span>患者编号 {identity.name}</span>
            <span>
              {identity.episode?.name
                ? `本次就诊 ${identity.episode.name}`
                : visitCaption(data)}
            </span>
          </Space>
          <div>
            {task.assessment_template} · 任务 {task.name} · {data.timezone}
          </div>
        </div>
        {error && <Alert showIcon type="error" title={error} />}
        {reading && !view && <Spin />}
        {stale && (
          <Alert
            showIcon
            type="warning"
            title="当前任务已变更，请关闭并重新载入后再办理。"
          />
        )}
        {view && !stale && !error && (
          <>
            {view.blocked && (
              <Alert showIcon type="info" title={view.blocked} />
            )}
            {ending ? (
              <ProCard title="结束本次接收" headerBordered>
                <p>不会向设备发送停机指令。未采纳的结果不会写入评分。</p>
                <Input.TextArea
                  rows={3}
                  aria-label="结束原因"
                  placeholder="请填写结束原因"
                  value={reason}
                  onChange={(e) => write(e.target.value)}
                  maxLength={500}
                  showCount
                />
              </ProCard>
            ) : (
              <>
                {canStart && (
                  <ProCard title="选择本次评估设备" headerBordered>
                    <Select
                      style={{ width: '100%' }}
                      size="large"
                      aria-label="评估设备"
                      placeholder="按设备名称或编号查找"
                      showSearch={{ optionFilterProp: 'label' }}
                      value={selected}
                      onChange={(v) => {
                        select(v);
                        confirm(false);
                      }}
                      options={view.devices.map((d) => ({
                        value: d.stamp,
                        label: d.label + ' · ' + d.code,
                      }))}
                    />
                    {device && (
                      <>
                        <p>
                          协议 {device.protocol} · 固件 {device.firmware} ·{' '}
                          {device.approval}
                        </p>
                        <div className={ui.tags}>
                          {device.fields.map((f) => (
                            <Tag
                              key={f.source}
                              color={f.idx ? 'cyan' : undefined}
                            >
                              {f.label}（{f.unit}） ·{' '}
                              {f.idx ? '第 ' + f.idx + ' 题' : '仅参考'}
                            </Tag>
                          ))}
                        </div>
                      </>
                    )}
                    <p>
                      仅接收一条已验签记录。接收期间暂缓手工评分，结果需本人核对后采纳。
                    </p>
                    <Checkbox
                      disabled={!device}
                      checked={checked}
                      onChange={(e) => confirm(e.target.checked)}
                    >
                      已核对患者、就诊、量表和现场设备
                    </Checkbox>
                  </ProCard>
                )}
                {state === 'open' && current?.session && !view.blocked && (
                  <ProCard title="等待设备回传" headerBordered>
                    <div className={ui.pair}>
                      <QRCode size={148} value={current.session} />
                      <div>
                        <b>{current.title}</b> · {current.protocol}
                        <p>
                          用院方网关扫描一次性会话码，或复制给该网关。二维码仅包含会话编号。
                        </p>
                        <Typography.Text copyable>
                          {current.session}
                        </Typography.Text>
                        <p className={ui.meta}>
                          接收至 {current.expires} · 每 5 秒刷新
                        </p>
                      </div>
                    </div>
                  </ProCard>
                )}
                {state === 'isolated' && (
                  <Alert
                    type="error"
                    showIcon
                    title="本次数据已隔离，未写入评估"
                    description={
                      current?.reason + ' 请结束接收，核对后重新发起。'
                    }
                  />
                )}
                {state === 'received' && current && (
                  <ProCard title="核对设备原始结果" headerBordered>
                    <Readings entry={current} />
                    {canAdopt && (
                      <Checkbox
                        checked={checked}
                        onChange={(e) => confirm(e.target.checked)}
                      >
                        已核对本次测量、单位及对应题目，确认采纳。正式评估仍需另行提交。
                      </Checkbox>
                    )}
                  </ProCard>
                )}
                {!pending && !view.history.length && view.blocked && (
                  <Empty
                    image={Empty.PRESENTED_IMAGE_SIMPLE}
                    description="暂无采集记录"
                  />
                )}
              </>
            )}
            {!!view.history.length && !ending && (
              <Collapse
                items={view.history.map((e) => ({
                  key: e.at,
                  label: (
                    <Space wrap>
                      <Tag color={e.status === 'adopt' ? 'cyan' : undefined}>
                        {e.status === 'adopt'
                          ? e.mode === 'scores'
                            ? '已采纳评分'
                            : '已采纳参考'
                          : '已结束'}
                      </Tag>
                      {e.title} · {e.at.slice(0, 16)}
                    </Space>
                  ),
                  children:
                    e.status === 'adopt' ? (
                      <Readings entry={e} />
                    ) : (
                      <p>{e.reason}</p>
                    ),
                }))}
              />
            )}
          </>
        )}
      </div>
    </Modal>
  );
}

export default function DeviceCapture({
  data,
  disabled,
  sync,
}: {
  data: Workspace;
  disabled: boolean;
  sync: () => void;
}) {
  const [open, show] = useState(false);
  const state = data.capture_status;
  if (!state) return null;
  return (
    <>
      <Button
        icon={<ApiOutlined aria-hidden />}
        disabled={disabled}
        title={disabled ? '请先保存修改，并处理待办的自评或交接' : undefined}
        type={state === 'received' ? 'primary' : 'default'}
        onClick={() => show(true)}
      >
        {labels[state]}
      </Button>
      {open && (
        <CapturePanel
          data={data}
          close={(refresh) => {
            show(false);
            if (refresh) sync();
          }}
        />
      )}
    </>
  );
}
