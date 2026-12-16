import { ProCard } from '@ant-design/pro-components';
import { Button, Tag } from 'antd';
import s from '../RoleList/Jobs.module.css';
import type { Feature, Template } from '../RoleList/workspace';
import {
  type PermissionContext,
  type PermissionObject,
  type PermissionRule,
  permissionLabels,
} from './service';

export function gaps(rules: PermissionRule[], f: Feature) {
  return f.required.filter(
    (key) => !rules.some((r) => !r.permlevel && r.rights[key]),
  );
}
export function supplement(context: PermissionContext, f: Feature) {
  const rules = structuredClone(context.rules);
  const missing = gaps(rules, f);
  if (!missing.length) return rules;
  if (rules.some((r) => !r.permlevel && r.if_owner))
    throw new Error('请在高级设置核对创建者限制');
  let base = rules.find((r) => !r.permlevel && !r.if_owner);
  if (!base) {
    base = {
      permlevel: 0,
      if_owner: 0,
      rights: Object.fromEntries(context.rights.map((r) => [r, 0])),
    };
    rules.push(base);
  }
  for (const key of missing) {
    if (!context.levels.find((l) => l.level === 0)?.rights.includes(key))
      throw new Error('当前单据不支持所选操作');
    base.rights[key] = 1;
  }
  return rules;
}
export default function BusinessView({
  info,
  objects,
  drafts,
  disabled,
  open,
  repair,
}: {
  info: Template;
  objects: PermissionObject[];
  drafts: Record<string, { rules: PermissionRule[] }>;
  disabled: boolean;
  open: (o: PermissionObject) => void;
  repair: (f: Feature[]) => void;
}) {
  const rows = info.features.map((f) => {
    const doc = objects.find((d) => f.doctype === d.doctype);
    const rules = drafts[f.doctype]?.rules || doc?.rules || [];
    const missing = gaps(rules, f);
    const limited = rules.some((r) => !r.permlevel && r.if_owner);
    return {
      f,
      doc,
      rules,
      missing,
      limited,
      canRepair: Boolean(
        doc?.can_edit && !limited && missing.length && !drafts[f.doctype],
      ),
    };
  });
  const candidates = rows.filter((r) => r.canRepair).map((r) => r.f);
  return (
    <ProCard variant="outlined" className={s.stack}>
      <div className={s.spread}>
        <div>
          <b>岗位基准　{info.version}</b>
          <div className={s.hint}>{info.scope}</div>
        </div>
        <Button
          onClick={() => repair(candidates)}
          disabled={disabled || !candidates.length}
        >
          补齐可修复项（{candidates.length}）
        </Button>
      </div>
      <p className={s.hint}>
        仅将缺少的基础操作加入待保存，已有额外授权保持原样。有创建者限制的对象请单独核对。
        {info.external}
      </p>
      {rows.map(({ f, doc, rules, missing, canRepair, limited }) => (
        <div key={f.doctype} className={s.rule}>
          <div>
            <b>{f.feature}</b>
            {drafts[f.doctype] && <Tag color="processing">待保存</Tag>}
            <div className={s.hint}>{doc?.label || '不在可配置范围'}</div>
          </div>
          <div className={s.row}>
            {!doc ? (
              <Tag>无法核验</Tag>
            ) : (
              f.required.map((key) => (
                <Tag
                  key={key}
                  color={missing.includes(key) ? 'warning' : 'cyan'}
                >
                  {missing.includes(key) ? '缺少' : ''}
                  {permissionLabels[key]}
                  {!missing.includes(key) &&
                  !rules.some(
                    (r) => !r.permlevel && !r.if_owner && r.rights[key],
                  )
                    ? ' · 仅创建者'
                    : ''}
                </Tag>
              ))
            )}
            {limited && <Tag>含创建者规则</Tag>}
          </div>
          <div className={s.actions}>
            {canRepair && (
              <Button disabled={disabled} onClick={() => repair([f])}>
                补齐
              </Button>
            )}
            {doc && (
              <Button type="link" disabled={disabled} onClick={() => open(doc)}>
                {doc.can_edit ? '配置' : '查看'}
              </Button>
            )}
          </div>
        </div>
      ))}
    </ProCard>
  );
}
