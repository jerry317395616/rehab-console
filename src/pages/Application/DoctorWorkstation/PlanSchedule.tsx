import {
  ProFormDigit,
  ProFormSelect,
  ProFormText,
} from '@ant-design/pro-components';
import { Alert, Button, Form } from 'antd';
import ui from './PlanLibrary.module.css';
import type { PlanForm } from './pathway';
import { capacity, formatDay, offset } from './planTiming';
import type { Choice } from './service';

const required = [{ required: true, message: '请填写此项' }];
export default function PlanSchedule({
  index: i,
  projects,
  dirty,
}: {
  index: number;
  projects: Choice[];
  dirty: () => void;
}) {
  const form = Form.useFormInstance<PlanForm>();
  return (
    <Form.Item noStyle shouldUpdate>
      {() => {
        const line = form.getFieldValue(['items', i]);
        const limits = projects.find(
          (p) => p.value === line?.therapy_type,
        )?.duration_defaults;
        const s = line?.schedule;
        const days = offset(
          formatDay(line?.ends_on || form.getFieldValue('ends_on')),
          formatDay(line?.starts_on || form.getFieldValue('starts_on')),
        );
        const max = capacity(days, s);
        const selected = (d: number, l: number) =>
          s?.period_kind === 'Calendar' &&
          s?.period_days === d &&
          s?.period_limit === l;
        const fill = (d: number, l?: number) => {
          form.setFieldValue(['items', i, 'schedule'], {
            period_kind: 'Calendar',
            period_days: d,
            period_limit: l,
            planned_duration: s?.planned_duration ?? limits?.planned_duration,
          });
          if (l !== undefined) {
            void form
              .validateFields([['items', i, 'schedule']], { recursive: true })
              .catch(() => {});
          }
          dirty();
        };
        if (line?.frequency && !s)
          return (
            <div className={ui.timing}>
              <ProFormText
                name={[i, 'frequency']}
                label="原计划频次"
                rules={required}
              />
              <Button onClick={() => fill(1)}>改用结构化频次</Button>
              <div className={ui.sub}>
                旧方案保留原频次。切换后请重新核对周期和次数上限。
              </div>
            </div>
          );
        return (
          <div className={ui.timing}>
            <div className={ui.quick}>
              <strong>频次与时长</strong>
              {[
                [1, 1],
                [1, 2],
                [7, 3],
                [7, 5],
              ].map(([days, limit]) => (
                <Button
                  key={days + '-' + limit}
                  size="small"
                  type={selected(days, limit) ? 'primary' : 'default'}
                  onClick={() => fill(days, limit)}
                >
                  {days === 1 ? '每日' : '每7天'}最多{limit}次
                </Button>
              ))}
            </div>
            <div className={ui.fields}>
              <ProFormSelect
                name={[i, 'schedule', 'period_kind']}
                label="计算方式"
                rules={required}
                allowClear={false}
                options={[
                  { value: 'Calendar', label: '固定周期' },
                  { value: 'Rolling', label: '滚动周期' },
                ]}
              />
              <ProFormDigit
                name={[i, 'schedule', 'period_days']}
                label="每周期天数"
                rules={required}
                min={1}
                max={366}
                fieldProps={{ precision: 0 }}
              />
              <ProFormDigit
                name={[i, 'schedule', 'period_limit']}
                label="每周期次数上限"
                rules={required}
                min={1}
                max={10000}
                fieldProps={{ precision: 0 }}
              />
              <ProFormDigit
                name={[i, 'schedule', 'planned_duration']}
                label="单次时长（分钟）"
                rules={required}
                min={limits?.duration_min || 1}
                max={limits?.duration_max || 720}
                fieldProps={{ precision: 0 }}
              />
            </div>
            <div className={ui.sub}>
              {s?.period_kind === 'Rolling'
                ? '任意连续周期均受次数上限限制'
                : '从医嘱开始日分段计算'}
              {limits
                ? ` · 单次允许 ${limits.duration_min}–${limits.duration_max} 分钟`
                : ''}
              {days > 0 && max > 0
                ? ` · ${days} 天内理论上限 ${max} 次，实际以排班和医嘱为准`
                : ''}
            </div>
            {line?.therapy_type && !limits && (
              <Alert
                showIcon
                type="warning"
                title="项目时长不可用，请核对项目设置。"
              />
            )}
            {max > 0 && line?.sessions > max && (
              <Alert
                type="error"
                showIcon
                title="计划次数超过周期上限，请调整次数、频次或起止日期。"
              />
            )}
          </div>
        );
      }}
    </Form.Item>
  );
}
