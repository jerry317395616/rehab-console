import {
  ApartmentOutlined,
  FileTextOutlined,
  FormOutlined,
} from '@ant-design/icons';
import {
  DrawerForm,
  ModalForm,
  ProFormDependency,
  ProFormSelect,
  ProFormText,
  ProFormTextArea,
} from '@ant-design/pro-components';
import { Alert, App, Button, Drawer, Form, Space, Typography } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import { DataSection, dataStyles } from '../DataWorkspace';
import { MedicalPaper } from '../MedicalPaper';
import CategoryDirectory from './CategoryDirectory';
import * as S from './service';
import TemplateHub from './TemplateHub';
import { Paper, VersionDiff } from './TemplatePaper';
import WriterEditor from './WriterEditor';

const required = [{ required: true, message: '请填写或选择此项' }];
const actions = {
  submit: '提交审核',
  publish: '发布个人模板',
  approve: '审核通过',
  reject: '审核驳回',
  revise: '新建版本',
  recall: '撤回并修订',
  discard: '作废草稿',
  withdraw: '停用版本',
};
type Action = keyof typeof actions;

export default function MedicalTemplates({
  initialCategories = false,
  personal = false,
  reviewOnly = false,
}: {
  initialCategories?: boolean;
  personal?: boolean;
  reviewOnly?: boolean;
} = {}) {
  const { message, modal } = App.useApp();
  const [reload, bump] = useState(0);
  const refresh = () => bump((n) => n + 1);
  const [form] = Form.useForm<S.Values>();
  const kind = Form.useWatch('document_kind', form);
  const [options, setOptions] = useState<S.Options>();
  const [optionsError, setOptionsError] = useState('');
  const [draft, setDraft] = useState<{ row?: S.Detail; copy?: S.Detail }>();
  const viewRequest = useRef(0);
  const [previous, setPrevious] = useState<S.Detail>();
  const [categoryDirectory, setCategoryDirectory] = useState<
    | {
        company?: string;
      }
    | undefined
  >(initialCategories ? {} : undefined);
  const [sample, setSample] = useState<S.Preview>();
  const [review, setReview] = useState<'approve' | 'reject'>();
  const [writer, setWriter] = useState<S.WriterSession>();
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState('');
  const row = draft?.row;
  const editable = !reviewOnly && (!row || row.can_edit);
  const categories = options?.categories ?? [];
  const categoryLabel = (item: S.Category) =>
    [
      categories.find((parent) => parent.name === item.parent_category)
        ?.category_title,
      item.category_title,
    ]
      .filter(Boolean)
      .join(' / ');

  useEffect(() => {
    S.options()
      .then(setOptions)
      .catch((reason) => setOptionsError(errorMessage(reason)));
  }, []);

  function open(next?: { row?: S.Detail; copy?: S.Detail }) {
    viewRequest.current++;
    setSaveError('');
    setDraft(next);
    setPrevious(undefined);
    setDirty(false);
  }

  async function view(name: string) {
    let request = ++viewRequest.current;
    try {
      const detail = await S.detail(name);
      if (request !== viewRequest.current) return;
      if (
        reviewOnly &&
        (!detail.can_review ||
          detail.status !== 'In Review' ||
          detail.name !== name)
      ) {
        message.warning('模板待审状态已变化，请核对最新列表。');
        refresh();
        return;
      }
      open({ row: detail });
      request = viewRequest.current;
      if (detail.previous_template) {
        const prior = await S.detail(detail.previous_template);
        if (request === viewRequest.current) setPrevious(prior);
      }
    } catch (reason) {
      if (request === viewRequest.current) message.error(errorMessage(reason));
    }
  }

  async function transition(action: Action, note?: string) {
    if (!row || dirty) return false;
    try {
      const updated = await S.transition({
        name: row.name,
        expected: row.modified,
        action,
        note,
      });
      open(reviewOnly ? undefined : { row: updated });
      refresh();
      message.success(`${actions[action]}已完成`);
      return true;
    } catch (reason) {
      message.error(errorMessage(reason));
      return false;
    }
  }

  function confirm(action: Action) {
    if (action === 'approve' || action === 'reject') {
      setReview(action);
      return;
    }
    modal.confirm({
      title: actions[action],
      content:
        action === 'recall'
          ? '撤回此版本的审核，保留原文并建立下一版草稿。修订后需要重新提交审核。'
          : row?.template_title,
      onOk: async () => {
        if (!(await transition(action))) throw new Error('模板状态未更新');
      },
    });
  }

  function closeEditor() {
    if (busy) return;
    if (!dirty || !editable) {
      open();
      return;
    }
    modal.confirm({
      title: '放弃未保存的模板修改？',
      okText: '放弃修改',
      cancelText: '继续编辑',
      onOk: () => open(),
    });
  }

  function insertPlaceholder(key: string) {
    const editor = document.getElementById('medical-template-editor_body');
    if (!(editor instanceof HTMLTextAreaElement)) return;
    const text: string = form.getFieldValue('body') ?? '';
    const token = `{{${key}}}`;
    const start = editor.selectionStart ?? text.length;
    const end = editor.selectionEnd ?? start;
    const next = text.slice(0, start) + token + text.slice(end);
    if (next.length > 8000) {
      message.warning('插入后正文将超过 8000 字，请先精简内容。');
      return;
    }
    form.setFieldValue('body', next);
    setDirty(true);
    requestAnimationFrame(() => {
      editor.focus();
      editor.setSelectionRange(start + token.length, start + token.length);
    });
  }
  async function save(values: S.Values, write = false) {
    if (busy) return false;
    setBusy(true);
    setSaveError('');
    try {
      const updated = await S.save({
        values,
        name: row?.name,
        expected: row?.modified,
        copied_from: draft?.copy?.name,
        writer: options?.writer_ready ? '1' : '0',
      });
      open({ row: updated });
      refresh();
      message.success('模板草稿已保存');
      if (write) await openWriter(updated);
    } catch (reason) {
      setSaveError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
    return false;
  }

  async function openWriter(target: S.Detail) {
    setBusy(true);
    try {
      const session = await S.launch(target.name, target.modified);
      if (!/^\/writer\/w\/[a-zA-Z0-9_.%-]+$/.test(session.url)) {
        throw new Error('Writer 文档地址无效。');
      }
      setDraft({ row: { ...target, modified: session.modified } });
      setWriter(session);
    } catch (reason) {
      message.error(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  const operations: Action[] = [];
  if (!reviewOnly && row?.can_edit) {
    if (row.scope !== 'Personal') operations.push('submit');
    else if (row.status === 'Draft') operations.push('publish');
    operations.push('discard');
  }
  if (row?.can_review) operations.push('approve', 'reject');
  if (!reviewOnly && row?.can_recall) operations.push('recall');
  if (!reviewOnly && row?.can_revise) operations.push('revise');
  if (!reviewOnly && row?.can_withdraw) operations.push('withdraw');
  const initial: Partial<S.Values> = draft?.copy
    ? {
        ...draft.copy,
        ...(draft.copy.scope === 'Institution' &&
        !options?.can_manage_categories
          ? { scope: 'Personal' as const }
          : {}),
        template_title: `${draft.copy.template_title}（副本）`,
      }
    : (row ?? {
        scope: 'Personal',
        document_kind: 'Chart',
        company:
          options?.companies.length === 1
            ? options.companies[0].value
            : undefined,
      });
  const textMode =
    !options?.writer_ready && !row?.rich_body && !draft?.copy?.rich_body;

  return (
    <>
      {optionsError && <Alert showIcon type="error" title={optionsError} />}
      {reviewOnly && options && !options.can_review && (
        <Alert
          showIcon
          type="warning"
          title="当前账号暂无病历模板审核资格，请核对所属机构及专项授权。"
        />
      )}
      {options && !options.writer_ready && !reviewOnly && (
        <Alert
          showIcon
          type="info"
          title="本站尚未安装 Frappe Suite，可维护文本模板。"
        />
      )}
      {options && (!reviewOnly || options.can_review) && (
        <TemplateHub
          options={options}
          reviewOnly={reviewOnly}
          initialView={personal ? 'mine' : 'all'}
          reload={reload}
          create={() => open({})}
          categories={() => setCategoryDirectory({})}
          view={view}
        />
      )}
      {draft && (
        <DrawerForm<S.Values>
          name="medical-template-editor"
          key={row?.name ?? draft.copy?.name ?? 'new'}
          open
          width="min(880px, 100vw)"
          form={form}
          disabled={busy}
          scrollToFirstError={{ block: 'center', focus: true }}
          drawerProps={{
            destroyOnHidden: true,
            closable: !busy,
            keyboard: !busy,
            mask: { closable: false },
          }}
          title={
            row
              ? `病历模板 V${row.revision}`
              : draft.copy
                ? '复制模板'
                : '新增病历模板'
          }
          initialValues={initial}
          onOpenChange={(visible) => {
            if (!visible) closeEditor();
          }}
          onValuesChange={(changed) => {
            setDirty(true);
            setSaveError('');
            if ('company' in changed) form.setFieldValue('category', undefined);
          }}
          onFinish={(values) =>
            save({
              ...values,
              body: textMode
                ? values.body
                : (draft.copy?.body ??
                  (!options?.writer_ready ? row?.body : undefined)),
            })
          }
          submitter={{
            searchConfig: { submitText: '保存草稿' },
            render: (_, defaults) => [
              ...operations.map((action) => (
                <Button
                  key={action}
                  disabled={
                    dirty ||
                    busy ||
                    !!writer ||
                    (['publish', 'submit'].includes(action) && !row?.body)
                  }
                  onClick={() => confirm(action)}
                >
                  {actions[action]}
                </Button>
              )),
              ...(editable ? defaults : []),
            ],
          }}
        >
          {saveError && <Alert type="error" showIcon title={saveError} />}
          {row?.review_note && (
            <Alert
              showIcon
              type="info"
              title={row.review_note}
              description={row.reviewed_by_name}
            />
          )}
          <DataSection title="模板归属" icon={<ApartmentOutlined />}>
            <ProFormText
              name="template_title"
              label="模板名称"
              disabled={!editable}
              rules={[
                { required: true, whitespace: true, message: '请输入模板名称' },
              ]}
              placeholder="例如：门诊康复初诊记录"
              fieldProps={{ maxLength: 140 }}
            />
            <div className={dataStyles.fields}>
              <ProFormSelect
                name="company"
                label="所属机构"
                options={options?.companies}
                disabled={!!row}
                rules={required}
              />
              <ProFormSelect
                name="scope"
                label="适用范围"
                valueEnum={
                  options?.can_manage_categories || row?.scope === 'Institution'
                    ? S.scopes
                    : {
                        Personal: S.scopes.Personal,
                        Department: S.scopes.Department,
                      }
                }
                disabled={!!row}
                rules={required}
              />
              <ProFormSelect
                name="document_kind"
                label="文书用途"
                valueEnum={S.kinds}
                disabled={!!row}
                rules={required}
              />
              <ProFormDependency name={['company', 'scope']}>
                {({ company, scope }) => (
                  <>
                    {scope === 'Department' && (
                      <ProFormSelect
                        name="department"
                        label="适用科室"
                        options={options?.departments}
                        disabled={!!row}
                        rules={required}
                      />
                    )}
                    <ProFormSelect
                      name="category"
                      label="文档分类"
                      rules={required}
                      disabled={!editable || !company}
                      placeholder={
                        company ? '选择该机构的文档分类' : '请先选择所属机构'
                      }
                      fieldProps={{ showSearch: { optionFilterProp: 'label' } }}
                      extra={
                        editable &&
                        options && (
                          <Button
                            type="link"
                            onClick={() => setCategoryDirectory({ company })}
                          >
                            管理分类
                          </Button>
                        )
                      }
                      options={categories
                        .filter(
                          (item) =>
                            item.company === company &&
                            (item.enabled || item.name === row?.category),
                        )
                        .map((item) => ({
                          value: item.name,
                          label: categoryLabel(item),
                        }))}
                    />
                  </>
                )}
              </ProFormDependency>
            </div>
          </DataSection>
          <DataSection title="正文与预览" icon={<FormOutlined />}>
            {textMode && editable ? (
              <ProFormTextArea
                name="body"
                label="模板正文"
                rules={required}
                fieldProps={{
                  'aria-label': '模板正文',
                  rows: 7,
                  maxLength: 8000,
                  showCount: true,
                }}
                extra={
                  Object.keys(options?.placeholders ?? {}).length > 0 && (
                    <Space wrap size="small">
                      <Typography.Text type="secondary">
                        在光标处插入
                      </Typography.Text>
                      {Object.entries(options?.placeholders ?? {})
                        .filter(
                          ([key]) =>
                            kind === 'Chart' ||
                            !options?.chart_only?.includes(key),
                        )
                        .map(([key, label]) => (
                          <Button
                            key={key}
                            size="small"
                            title={`{{${key}}}`}
                            onClick={() => insertPlaceholder(key)}
                          >
                            {label}
                          </Button>
                        ))}
                    </Space>
                  )
                }
              />
            ) : row?.rich_body || draft.copy?.rich_body ? (
              <div
                style={{
                  display: 'flex',
                  height: 'min(46dvh,480px)',
                  marginBottom: 12,
                }}
              >
                <MedicalPaper
                  embedded
                  label="模板原文排版"
                  html={row?.rich_body || draft.copy?.rich_body || ''}
                  context={{ title: '病历模板', watermark: '模板原文' }}
                />
              </div>
            ) : (
              (row?.body || draft.copy?.body) && (
                <Typography.Paragraph style={{ whiteSpace: 'pre-wrap' }}>
                  {row?.body ?? draft.copy?.body}
                </Typography.Paragraph>
              )
            )}
            {editable && options?.writer_ready && (!row || dirty) && (
              <Typography.Paragraph type="secondary">
                点击下方按钮即可保存并打开
                Writer，编辑后用「校验与预览」检查分页。
              </Typography.Paragraph>
            )}
            <Space wrap>
              {editable && options?.writer_ready && (
                <Button
                  type="primary"
                  loading={busy}
                  onClick={async () => {
                    if (row && !dirty) return openWriter(row);
                    const values = await form
                      .validateFields()
                      .catch(() => null);
                    if (values)
                      await save({ ...values, body: draft.copy?.body }, true);
                  }}
                >
                  {row ? '用 Writer 编辑正文' : '保存并开始编写'}
                </Button>
              )}
              {row && (
                <>
                  <Button
                    disabled={dirty || !row.body}
                    onClick={() =>
                      S.preview(row.name)
                        .then(setSample)
                        .catch((reason) => message.error(errorMessage(reason)))
                    }
                  >
                    示例预览
                  </Button>
                  {!reviewOnly && (
                    <Button
                      disabled={dirty || !row.body}
                      onClick={() => open({ copy: row })}
                    >
                      复制模板
                    </Button>
                  )}
                </>
              )}
            </Space>
          </DataSection>
          {previous && row && <VersionDiff previous={previous} current={row} />}
          {!!row?.history.length && (
            <Space wrap>
              <Typography.Text strong>版本记录</Typography.Text>
              {row.history.map((version) => (
                <Button
                  key={version.name}
                  type="link"
                  disabled={dirty || version.name === row.name}
                  onClick={() => view(version.name)}
                >
                  V{version.revision} · {S.states[version.status]}
                </Button>
              ))}
            </Space>
          )}
        </DrawerForm>
      )}
      {row && writer && (
        <WriterEditor
          name={row.name}
          session={writer}
          options={options}
          template={row}
          savedBody={row.rich_body}
          onAutoSave={(updated) => setDraft({ row: updated })}
          fields={Object.fromEntries(
            Object.entries(options?.placeholders ?? {}).filter(
              ([key]) =>
                row.document_kind === 'Chart' ||
                !options?.chart_only?.includes(key),
            ),
          )}
          onClose={() => {
            setWriter(undefined);
            refresh();
          }}
          onSave={(updated) => {
            setWriter(undefined);
            open({ row: updated });
            refresh();
            message.success('Writer 正文已保存到模板草稿');
          }}
        />
      )}
      {sample && (
        <Drawer
          title={`示例预览 V${sample.revision}`}
          open
          onClose={() => setSample(undefined)}
          size="min(944px, 100vw)"
        >
          <Paper sample={sample} />
        </Drawer>
      )}
      {review && (
        <ModalForm<{ note: string }>
          open
          title={actions[review]}
          width="min(560px, 100vw)"
          submitter={{ searchConfig: { submitText: actions[review] } }}
          onOpenChange={(open) => {
            if (!open) setReview(undefined);
          }}
          onFinish={({ note }) => transition(review, note)}
        >
          <DataSection
            title={row?.template_title || '待审核模板'}
            icon={<FileTextOutlined />}
          >
            {row && (
              <Typography.Paragraph type="secondary">
                {row.company} · V{row.revision} · {S.kinds[row.document_kind]}
              </Typography.Paragraph>
            )}
            <ProFormTextArea
              name="note"
              label="审核意见"
              rules={[
                { required: true, whitespace: true, message: '请填写审核意见' },
              ]}
              fieldProps={{ maxLength: 2000, showCount: true, rows: 3 }}
            />
          </DataSection>
        </ModalForm>
      )}
      {categoryDirectory && (
        <Drawer
          title="病历文档分类"
          size="min(100vw, 1100px)"
          open
          onClose={() => setCategoryDirectory(undefined)}
        >
          <CategoryDirectory
            company={categoryDirectory.company}
            initialOptions={options}
            onOptions={(o) => {
              setOptions(o);
              refresh();
            }}
          />
        </Drawer>
      )}
    </>
  );
}
