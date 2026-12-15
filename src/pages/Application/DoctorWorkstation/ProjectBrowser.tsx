import {
  AppstoreOutlined,
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
  StarFilled,
  StarOutlined,
} from '@ant-design/icons';
import {
  ModalForm,
  ProFormSelect,
  ProFormText,
} from '@ant-design/pro-components';
import {
  Alert,
  App,
  Button,
  Empty,
  Input,
  Popconfirm,
  Segmented,
  Spin,
  TreeSelect,
} from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import { dialogProps, popProps, SurfaceTitle } from './ClinicalSurface';
import css from './ProjectBrowser.module.css';
import * as S from './service';

type Props = {
  visit: string;
  care: string;
  value?: string;
  onChoose: (choice: S.Choice, prior?: S.Prior, others?: S.Choice[]) => void;
  disabled: boolean;
};

const tabs = ['全部', '常用', '最近', '套餐', '历史'];
const empty = (description: string) => (
  <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={description} />
);
const nameOf = (item: S.Choice) => item.label.split(' · ')[0];

export default function ProjectBrowser(props: Props) {
  const [attempt, retry] = useState(0);
  return (
    <Directory
      key={JSON.stringify([props.visit, props.care, attempt])}
      {...props}
      reload={() => retry((v) => v + 1)}
    />
  );
}

function Directory({
  visit,
  care,
  value,
  onChoose,
  disabled,
  reload,
}: Props & { reload: () => void }) {
  const { message } = App.useApp();
  const [data, setData] = useState<S.Library>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [query, search] = useState('');
  const [tab, switchTo] = useState('全部');
  const [category, filter] = useState('');
  const [prior, setPrior] = useState<S.Prior[]>();
  const [published, setPublished] = useState<S.Bundle[]>();
  const [notice, setNotice] = useState('');
  const [editing, edit] = useState<S.Bundle>();
  const term = query.trim().toLocaleLowerCase();
  useEffect(() => {
    let live = true;
    S.picker(visit, care).then(
      (result) => {
        if (live) setData(result);
      },
      (e) => {
        if (live) setError(errorMessage(e));
      },
    );
    return () => {
      live = false;
    };
  }, [visit, care]);
  useEffect(() => {
    let live = true;
    setNotice('');
    const fail = (e: unknown) => {
      if (live) setNotice(errorMessage(e));
    };
    if (tab === '历史') {
      setPrior(undefined);
      S.priorOrders(visit, care).then((items) => {
        if (live) setPrior(items);
      }, fail);
    }
    if (tab === '套餐') {
      setPublished(undefined);
      S.published(visit, care).then((v) => {
        if (live) setPublished(v.available ? v.bundles : []);
      }, fail);
    }
    return () => {
      live = false;
    };
  }, [visit, care, tab]);
  async function save(change: S.PreferenceChange) {
    if (!data || disabled || busy) return false;
    setBusy(true);
    try {
      const personal = await S.preference(visit, care, data.version, change);
      setData({ ...data, ...personal });
      return true;
    } catch (e) {
      message.error(errorMessage(e));
      return false;
    } finally {
      setBusy(false);
    }
  }
  const { byId, categories } = useMemo(() => {
    const byId = new Map<string, S.Choice>();
    const groups = new Map<string, number>();
    for (const item of data?.projects ?? []) {
      byId.set(item.value, item);
      const key = item.category || '未分类';
      groups.set(key, (groups.get(key) || 0) + 1);
    }
    return {
      byId,
      categories: [
        {
          title: `全部分类 · ${byId.size}`,
          value: '',
          children: Array.from(groups, ([key, count]) => ({
            title: `${key} · ${count}`,
            value: key,
          })),
        },
      ],
    };
  }, [data?.projects]);
  const resolve = (ids: string[]) => ids.flatMap((id) => byId.get(id) ?? []);
  const matches = (item: S.Choice) =>
    [item.label, item.value, item.search_code, item.category].some((v) =>
      v?.toLocaleLowerCase().includes(term),
    );
  const choices = !data
    ? []
    : tab === '最近'
      ? resolve(data.recent)
      : tab === '常用'
        ? resolve(data.favorites)
        : data.projects.filter(
            (item) => !category || (item.category || '未分类') === category,
          );
  const items = choices.filter(matches);
  const previous = prior?.filter((row) => {
    const item = byId.get(row.therapy_type);
    return (
      item &&
      (matches(item) ||
        row.name.toLowerCase().includes(term) ||
        row.order_item.toLowerCase().includes(term))
    );
  });
  function bundles(rows: S.Bundle[], mine: boolean) {
    const filtered = rows.filter(
      (b) =>
        b.title.toLowerCase().includes(term) ||
        resolve(b.projects).some(matches),
    );
    if (!filtered.length)
      return (
        <small>
          {term
            ? '未找到匹配的套餐'
            : mine
              ? '保存经常一起开立的项目，下次可按顺序核对。'
              : '暂无可用的院内治疗套餐'}
        </small>
      );
    return filtered.map((bundle) => {
      const projects = resolve(bundle.projects);
      const unavailable =
        bundle.unavailable ||
        !projects.length ||
        projects.length !== bundle.projects.length;
      return (
        <section className={css.group} key={bundle.id}>
          <strong>
            {bundle.title}
            {bundle.version ? ` · V${bundle.version}` : ''}
          </strong>
          <small>
            {unavailable
              ? '部分项目在当前场景不可用，不能整组带入。'
              : projects.map(nameOf).join('、')}
          </small>
          <div className={css.tools}>
            <Button
              size="small"
              type="primary"
              ghost
              disabled={unavailable || disabled || busy}
              onClick={() =>
                onChoose(projects[0], undefined, projects.slice(1))
              }
            >
              逐项带入{unavailable ? '' : ` · ${projects.length}`}
            </Button>
            {mine && (
              <>
                <Button
                  size="small"
                  type="link"
                  disabled={disabled || busy || unavailable}
                  onClick={() => edit(bundle)}
                >
                  编辑
                </Button>
                <Popconfirm
                  {...popProps}
                  title="删除这个个人套餐？"
                  onConfirm={() => save({ action: 'remove', id: bundle.id })}
                >
                  <Button
                    size="small"
                    type="text"
                    danger
                    disabled={busy || disabled}
                  >
                    删除
                  </Button>
                </Popconfirm>
              </>
            )}
          </div>
        </section>
      );
    });
  }
  return (
    <aside className={css.browser} aria-label="选择治疗项目">
      <h3>
        <AppstoreOutlined />
        治疗项目
        <Button
          type="text"
          size="small"
          aria-label="刷新项目列表"
          icon={<ReloadOutlined />}
          disabled={busy}
          onClick={reload}
          style={{ marginLeft: 'auto' }}
        />
      </h3>
      <Segmented
        block
        value={tab}
        options={tabs}
        onChange={(v) => {
          switchTo(v);
          search('');
        }}
      />
      <Input
        allowClear
        value={query}
        onChange={(e) => search(e.target.value)}
        aria-label="搜索治疗项目"
        placeholder={
          tab === '套餐'
            ? '搜索套餐或项目'
            : tab === '历史'
              ? '搜索项目或医嘱号'
              : '项目名称、编码或助记码'
        }
        prefix={<SearchOutlined aria-hidden />}
        maxLength={120}
      />
      {tab === '全部' && (
        <TreeSelect
          aria-label="治疗项目分类树"
          treeDefaultExpandAll
          value={category}
          onChange={filter}
          treeData={categories}
          style={{ width: '100%' }}
        />
      )}
      <div className={css.list} key={JSON.stringify([tab, term, category])}>
        {error ? (
          <Alert
            type="warning"
            title={error}
            action={
              <Button size="small" onClick={reload}>
                重试
              </Button>
            }
          />
        ) : !data ? (
          <Spin size="small" />
        ) : tab === '套餐' ? (
          <>
            <div className={css.tools}>
              <strong>我的套餐</strong>
              <Button
                size="small"
                icon={<PlusOutlined aria-hidden />}
                disabled={disabled || busy}
                onClick={() => edit({ id: '', title: '', projects: [] })}
              >
                新建套餐
              </Button>
            </div>
            <small>只带入项目组合，逐项核对后加入清单。</small>
            {bundles(data.bundles, true)}
            <h4>院内已发布</h4>
            {notice ? (
              <Alert type="warning" title={notice} />
            ) : published ? (
              bundles(published, false)
            ) : (
              <Spin size="small" />
            )}
            <small>仅供组合参考，正式方案分派请通过原方案入口办理。</small>
          </>
        ) : tab === '历史' ? (
          <>
            <small>本机构同一患者的既往就诊 · 最多 30 项</small>
            {notice ? (
              <Alert type="warning" title={notice} />
            ) : !previous ? (
              <Spin size="small" />
            ) : !previous.length ? (
              empty('暂无匹配且可引用的既往医嘱')
            ) : (
              previous.map((row) => {
                const project = byId.get(row.therapy_type);
                if (!project) return null;
                return (
                  <section className={css.group} key={row.name}>
                    <strong>{nameOf(project)}</strong>
                    <small>
                      {row.start_date} 至 {row.end_date}
                    </small>
                    <small>
                      计划 {row.sessions} 次 · 每 {row.schedule.period_days}{' '}
                      天最多 {row.schedule.period_limit} 次
                    </small>
                    <small>
                      {row.name} · {row.order_item}
                    </small>
                    <Button
                      size="small"
                      disabled={disabled}
                      onClick={() => onChoose(project, row)}
                    >
                      引用项目与频次
                    </Button>
                  </section>
                );
              })
            )}
          </>
        ) : !items.length ? (
          empty(
            term || (category && tab === '全部')
              ? '没有匹配的项目'
              : tab === '常用'
                ? '点击项目右侧的星标加入常用'
                : tab === '最近'
                  ? '暂无近期使用的治疗项目'
                  : '当前场景暂无可用项目',
          )
        ) : (
          items.map((item) => {
            const favorite = data.favorites.includes(item.value);
            const [label, ...code] = item.label.split(' · ');
            return (
              <div
                key={item.value}
                className={css.entry}
                data-selected={value === item.value}
              >
                <button
                  type="button"
                  className={css.pick}
                  aria-pressed={value === item.value}
                  disabled={disabled}
                  onClick={() => onChoose(item)}
                >
                  <b>{label}</b>
                  <small>
                    {[
                      code.join(' · ') || item.category,
                      item.duration_defaults
                        ? `${item.duration_defaults.planned_duration} 分钟`
                        : '时长待核对',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                </button>
                <Button
                  size="small"
                  type="text"
                  aria-label={`${favorite ? '取消常用' : '加入常用'} ${label}`}
                  disabled={disabled || busy}
                  icon={
                    favorite ? (
                      <StarFilled style={{ color: '#d38c12' }} />
                    ) : (
                      <StarOutlined />
                    )
                  }
                  onClick={() =>
                    save({
                      action: favorite ? 'unfavorite' : 'favorite',
                      project: item.value,
                    })
                  }
                />
              </div>
            );
          })
        )}
      </div>
      {editing && (
        <ModalForm<{ title: string; projects: string[] }>
          open
          width={500}
          name="doctor-personal-bundle"
          submitter={{ searchConfig: { submitText: '保存套餐' } }}
          title={
            <SurfaceTitle kind="team">
              {editing.id ? '编辑个人套餐' : '新建个人套餐'}
            </SurfaceTitle>
          }
          initialValues={editing}
          modalProps={{
            ...dialogProps,
            mask: { closable: false },
            destroyOnHidden: true,
          }}
          onOpenChange={(open) => {
            if (!open) edit(undefined);
          }}
          onFinish={({ title, projects }) =>
            save({
              action: 'save',
              title,
              projects,
              id: editing.id || undefined,
            })
          }
        >
          <ProFormText
            name="title"
            label="套餐名称"
            placeholder="输入便于辨认的组合名称"
            fieldProps={{ maxLength: 40 }}
            rules={[{ required: true, whitespace: true }]}
          />
          <ProFormSelect
            name="projects"
            label="套餐内项目"
            mode="multiple"
            showSearch
            options={data?.projects.map(({ value, label }) => ({
              value,
              label,
            }))}
            rules={[{ required: true }]}
            fieldProps={{ maxCount: 30, optionFilterProp: 'label' }}
            extra="按选择顺序逐项开立，最多 30 项。请勿在名称中填写患者信息。"
          />
        </ModalForm>
      )}
    </aside>
  );
}
