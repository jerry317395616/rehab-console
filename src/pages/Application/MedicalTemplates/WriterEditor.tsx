import { SnippetsOutlined } from '@ant-design/icons';
import { Alert, App, Button, Drawer, Select, Space, Typography } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { errorMessage } from '../ChargeCatalog/feedback';
import { DataTitle, dataStyles } from '../DataWorkspace';
import { styleTemplateEditor } from '../MedicalPaper/style';
import css from './hub.module.less';
import {
  type Detail,
  kinds,
  type Options,
  type Preview,
  previewBody,
  scopes,
  sync,
  type WriterSession,
} from './service';
import { FieldLibrary } from './TemplateHub';
import { Paper } from './TemplatePaper';

type EmbeddedEditor = HTMLElement & {
  editor?: {
    getHTML(): string;
    on?(event: 'update', listener: () => void): void;
    off?(event: 'update', listener: () => void): void;
    commands: {
      focus(): boolean;
      insertContent(value: string): boolean;
      setContent(html: string, options: { emitUpdate: boolean }): boolean;
    };
  };
};

// Frappe returns the hospital's wall time, independent of the operator's browser.
export function savedTime(modified: string, timezone?: string) {
  const part = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})(?:\.\d+)?$/.exec(
    modified,
  );
  return part
    ? `已自动保存 · 医院时间 ${part[1]} ${part[2]}${timezone ? ' (' + timezone + ')' : ''}`
    : '已自动保存';
}

function embeddedEditor(frame: HTMLIFrameElement | null, url: string) {
  const doc = frame?.contentDocument;
  const path = doc?.location.pathname;
  if (path !== url && !path?.startsWith(`${url}/`)) return;
  return doc?.querySelector<EmbeddedEditor>(
    '.tiptap.ProseMirror[contenteditable="true"]',
  )?.editor;
}

export default function WriterEditor({
  name,
  session,
  savedBody,
  fields,
  onClose,
  onSave,
  onAutoSave,
  options,
  template,
}: {
  name: string;
  session: WriterSession;
  savedBody?: string;
  fields: Record<string, string>;
  onClose: () => void;
  options?: Options;
  template?: Detail;
  onAutoSave?: (detail: Detail) => void;
  onSave: (detail: Detail) => void;
}) {
  const { modal } = App.useApp();
  const [frame, setFrame] = useState<HTMLIFrameElement | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [ready, setReady] = useState(false);
  const [localDraft, setLocalDraft] = useState<string>();
  const [loadError, setLoadError] = useState('');
  const [variable, setVariable] = useState<string>();
  const [error, setError] = useState('');
  const saving = useRef(false);
  const latest = useRef(savedBody);
  const stamp = useRef(session.modified);
  const [sample, show] = useState<Preview>();
  const [checking, check] = useState(false);
  const [notice, status] = useState('编辑后自动保存草稿');
  const timer = useRef<number>(undefined);
  const automatic = useRef<() => void>(() => {});
  const schedule = useRef<() => void>(() => {});
  schedule.current = () => {
    if (!onAutoSave) return;
    window.clearTimeout(timer.current);
    status('正在编辑，等待保存');
    timer.current = window.setTimeout(() => automatic.current(), 2500);
  };
  const initialBody = useRef('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const iframe = frame;
    if (!iframe) return;
    let interval: number;
    let timeout: number;
    let initialized: Document | null = null;
    let unsubscribe: (() => void) | undefined;
    let unstyle: (() => void) | undefined;
    function mark(e: Event) {
      if (
        e.isTrusted &&
        (e.target as HTMLElement)?.closest?.('.tiptap.ProseMirror')
      )
        schedule.current();
    }
    function detach() {
      unsubscribe?.();
      unstyle?.();
      initialized?.removeEventListener('input', mark, true);
      window.clearTimeout(timer.current);
    }
    function stop() {
      window.clearInterval(interval);
      window.clearTimeout(timeout);
    }
    function initialize() {
      const active = embeddedEditor(iframe, session.url);
      if (!active) return;
      stop();
      try {
        const original = active.getHTML();
        const savedBody = latest.current;
        if (savedBody && original !== savedBody) {
          // Writer can mount a cached document before its fresh response arrives.
          if (!active.commands.setContent(savedBody, { emitUpdate: false })) {
            throw new Error('无法载入已保存的模板正文。请重新加载编辑器。');
          }
          if (active.getHTML() !== original) setLocalDraft(original);
        }
        initialBody.current = active.getHTML();
        // Toolbar commands may emit a transaction without a DOM input event.
        const breakCount = () =>
          active.getHTML().split('data-page-break="true"').length - 1;
        let previous = breakCount();
        const trackBreak = () => {
          const current = breakCount();
          if (previous !== current) schedule.current();
          previous = current;
        };
        active.on?.('update', trackBreak);
        unsubscribe = () => active.off?.('update', trackBreak);
        initialized = iframe?.contentDocument ?? null;
        initialized?.addEventListener('input', mark, true);
        if (initialized) unstyle = styleTemplateEditor(initialized);
        setReady(true);
      } catch (reason) {
        setLoadError(errorMessage(reason));
      }
    }
    function start() {
      if (initialized && initialized === iframe?.contentDocument) return;
      detach();
      stop();
      setReady(false);
      setLoadError('');
      setLocalDraft(undefined);
      interval = window.setInterval(initialize, 100);
      timeout = window.setTimeout(() => {
        stop();
        setLoadError('Writer 编辑区尚未就绪。请重新加载，或核对文档编辑权限。');
      }, 45000);
      initialize();
    }
    start();
    iframe.addEventListener('load', start);
    return () => {
      detach();
      stop();
      iframe.removeEventListener('load', start);
    };
  }, [session.url, frame]);

  function editor() {
    const active = embeddedEditor(frame, session.url);
    if (!ready || !active) {
      throw new Error(
        'Writer 编辑区尚未就绪。请等待加载，并核对当前文档的编辑权限。',
      );
    }
    return active;
  }

  function restoreLocalDraft() {
    if (!localDraft) return;
    modal.confirm({
      title: '用本机正文替换当前编辑内容？',
      content: '恢复后请核对正文，继续编辑时将自动保存到当前模板草稿。',
      okText: '使用本机正文',
      cancelText: '保留当前编辑内容',
      onOk() {
        if (editor().commands.setContent(localDraft, { emitUpdate: true })) {
          setLocalDraft(undefined);
          status('已恢复，请核对后保存');
        }
      },
    });
  }

  function close() {
    if (saving.current) return;
    const active = ready && embeddedEditor(frame, session.url);
    if (!active || active.getHTML() === initialBody.current) {
      onClose();
      return;
    }
    window.clearTimeout(timer.current);
    modal.confirm({
      onCancel: () => schedule.current(),
      title: '关闭正文编辑器？',
      content: '这次编辑尚未保存到模板草稿。',
      okText: '放弃本次编辑',
      cancelText: '继续编辑',
      onOk: onClose,
    });
  }

  function insert(variable?: string) {
    if (!variable || !Object.hasOwn(fields, variable)) return;
    setError('');
    try {
      const active = editor();
      active.commands.focus();
      const token = '{{' + variable + '}}';
      if (
        !active.commands.insertContent(
          variable.endsWith('_table') ? '<p>' + token + '</p>' : token,
        )
      ) {
        throw new Error('字段未插入，请在正文内选择插入位置后重试。');
      }
      schedule.current();
    } catch (reason) {
      setError(errorMessage(reason));
    }
  }

  automatic.current = () => {
    void save(true);
  };
  async function save(auto = false) {
    if (saving.current) return;
    window.clearTimeout(timer.current);
    saving.current = true;
    setError('');
    setBusy(true);
    try {
      const html = editor().getHTML();
      if (auto && html === initialBody.current) {
        status('草稿无变更');
        return;
      }
      status('正在保存草稿…');
      const updated = await sync(name, stamp.current, html);
      stamp.current = updated.modified;
      initialBody.current = html;
      latest.current = updated.rich_body ?? html;
      const changed = editor().getHTML() !== html;
      if (auto || changed) {
        onAutoSave?.(updated);
        if (changed) schedule.current();
        else status(savedTime(updated.modified, session.timezone));
      } else onSave(updated);
    } catch (reason) {
      status('草稿未保存');
      const details = errorMessage(reason);
      setError(
        details === '当前记录正被其他操作处理，本次操作已回滚，请刷新后重试。'
          ? '模板暂时被占用，正文仍在当前编辑窗口。请稍后再次点击「保存模板正文」。'
          : details,
      );
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  async function validate() {
    check(true);
    setError('');
    try {
      show(await previewBody(name, editor().getHTML()));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      check(false);
    }
  }

  return (
    <Drawer
      open
      title="Writer 模板正文"
      size="100vw"
      onClose={close}
      closable={!busy}
      keyboard={!busy}
      mask={{ closable: false }}
      extra={
        <Button
          type="primary"
          disabled={!ready}
          loading={busy}
          onClick={() => save()}
        >
          保存模板正文
        </Button>
      }
    >
      <Space orientation="vertical" style={{ width: '100%' }}>
        {error && <Alert showIcon type="error" title={error} />}
        {loadError && (
          <Alert
            showIcon
            type="error"
            title={loadError}
            action={
              <Button onClick={() => setAttempt((value) => value + 1)}>
                重新加载
              </Button>
            }
          />
        )}
        {localDraft && (
          <Alert
            showIcon
            type="info"
            title="已载入上次保存的模板正文。本机还留有一份不同的正文。"
            action={
              <Button disabled={busy} onClick={restoreLocalDraft}>
                使用本机正文
              </Button>
            }
          />
        )}
        <div className={dataStyles.actionBar}>
          <DataTitle icon={<SnippetsOutlined />}>模板字段</DataTitle>
          <Select
            aria-label="模板字段"
            placeholder="查找模板字段"
            style={{ width: 200, maxWidth: '100%' }}
            showSearch={{ optionFilterProp: 'label' }}
            value={variable}
            onChange={setVariable}
            options={Object.entries(fields).map(([value, label]) => ({
              value,
              label,
            }))}
          />
          {variable && (
            <Typography.Text
              code
              aria-live="polite"
            >{`{{${variable}}}`}</Typography.Text>
          )}
          <Button
            onClick={() => insert(variable)}
            disabled={!ready || !variable || busy}
          >
            插入字段
          </Button>
          {options && (
            <Button loading={checking} disabled={!ready} onClick={validate}>
              校验与预览
            </Button>
          )}
          {onAutoSave && (
            <Typography.Text type="secondary" aria-live="polite">
              {notice}
            </Typography.Text>
          )}
        </div>
        {!ready && !loadError && (
          <Typography.Text role="status">正在载入模板正文…</Typography.Text>
        )}
        <div
          className={css.editor}
          style={options ? undefined : { gridTemplateColumns: 'minmax(0,1fr)' }}
        >
          {options && template && (
            <aside className={css.rail}>
              <Typography.Title level={5}>
                {template.template_title}
              </Typography.Title>
              <p>
                {kinds[template.document_kind]} · {scopes[template.scope]} · V
                {template.revision}
              </p>
              <p>
                {template.company} {template.department}
              </p>
              <FieldLibrary
                options={options}
                kind={template.document_kind}
                onInsert={insert}
              />
            </aside>
          )}
          <iframe
            key={attempt}
            ref={setFrame}
            title="Frappe Writer"
            src={session.url}
            style={{
              width: '100%',
              height: 'max(240px, calc(100dvh - 190px))',
              border: 0,
              visibility: ready ? 'visible' : 'hidden',
            }}
          />
        </div>
        {sample && (
          <Drawer
            title="校验通过 · 示例预览"
            open
            onClose={() => show(undefined)}
            size="min(944px,100vw)"
          >
            <Paper sample={sample} />
          </Drawer>
        )}
      </Space>
    </Drawer>
  );
}
