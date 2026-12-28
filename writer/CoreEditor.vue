<!-- Adapted from Frappe Suite Writer CoreEditor.vue (AGPL-3.0). See README.md. -->
<template>
 <div class="surface" @keydown.capture="shortcut">
  <FTextEditor ref="textEditor" v-model="localContent" :extensions="editorExtensions" :editable="editable"
    placeholder="在此书写病历，或从右侧选择病历模板…" @change="change">
   <template #default="{editor}">
    <div class="tools" role="toolbar" aria-label="Writer 排版工具" v-if="editor">
     <button v-for="[text,label,action,mark] of tools" :key="label" :title="label" :aria-label="label"
       :class="{active:mark&&editor.isActive(mark)}" :disabled="!editable||(label==='插入分页符' && (editor.isActive('table') || editor.isActive('listItem') || editor.isActive('blockquote')))"
       @mousedown.prevent @click="action(editor.chain().focus()).run()">{{text}}</button>
     <a href="#" @click.prevent="source">Writer 源码</a>
    </div>
    <div class="paper" id="editor-scroll-container" v-if="editor">
     <EditorContent :editor="editor" role="textbox" aria-label="病历正文" aria-multiline="true" class="prose-v3"/>
    </div>
   </template>
  </FTextEditor>
 </div>
</template>
<script setup>
import {computed,ref,watch,onBeforeUnmount} from 'vue'
import {Editor as FTextEditor, EditorContent, RichTextKit} from 'frappe-ui/editor'
import {Node as TipTapNode} from '@tiptap/vue-3'
import {CharacterCount, Selection} from '@tiptap/extensions'
import {CoreEditorExtension} from './extensions/core-editor'
import CleanStyles from './extensions/clean-styles'
import ExtendedParagraph from './extensions/extended-paragraph'
import {JoinAdjacentLists} from './extensions/join-adjacent-lists'

const props=defineProps({port:MessagePort,rawContent:String})
const localContent=ref(props.rawContent??'')
const textEditor=ref(null)
const editor=computed(()=>textEditor.value?.editor)
const editable=ref(true)
const PageBreak = TipTapNode.create({
 name:'pageBreak',group:'block',atom:true,
 parseHTML:()=>[{tag:'div[data-page-break="true"]',getAttrs:node=>node.childNodes.length?false:null}],
 renderHTML:()=>['div',{'data-page-break':'true'}]
})
const editorExtensions=[
 PageBreak,
 RichTextKit.configure({starterKit:{paragraph:false,code:false,codeBlock:false},image:false,video:false,
  attachment:false,iframe:false,mention:false,tag:false,emoji:false,taskList:false,link:false,
  slashCommands:false,highlight:false,typography:false,contentPaste:false}),
 ExtendedParagraph,CoreEditorExtension,CharacterCount,Selection,
 CleanStyles.configure({allowProperty:(_prop,value)=>value!=='',validators:{lineHeight:value=>!value.endsWith('%')}}),
 JoinAdjacentLists
]
const tools=[
 ['↶','撤销',c=>c.undo()],['↷','重做',c=>c.redo()],['正文','正文',c=>c.setParagraph()],
 ['标题','标题',c=>c.toggleHeading({level:2}),'heading'],['B','加粗',c=>c.toggleBold(),'bold'],
 ['I','斜体',c=>c.toggleItalic(),'italic'],['U','下划线',c=>c.toggleUnderline(),'underline'],
 ['• 列表','无序列表',c=>c.toggleBulletList(),'bulletList'],['1. 列表','有序列表',c=>c.toggleOrderedList(),'orderedList'],
 ['左对齐','左对齐',c=>c.setTextAlign('left')],['居中','居中',c=>c.setTextAlign('center')],
 ['分页','插入分页符',c=>c.insertContent([{type:'pageBreak'},{type:'paragraph'}])],
 ['表格','插入表格',c=>c.insertTable({rows:3,cols:3,withHeaderRow:true})],
 ['＋行','插入行',c=>c.addRowAfter()],['＋列','插入列',c=>c.addColumnAfter()],['删表','删除表格',c=>c.deleteTable()]
]
// Ignore generated heading anchors, which are UI state rather than chart edits.
function stable(value){return value.replace(/ (?:data-toc-id|id)="toc-[a-zA-Z0-9-]+"/g,'')}
let observer
let previous
function send(type,html){
 const body=stable(html)
 if(type==='change'&&body===previous)return
 previous=body
 props.port.postMessage({type,html:body})
}
function change(value){send('change',value)}
function shortcut(event){
 if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==='s'){
 event.preventDefault();send('save',editor.value.getHTML())
 }
}
watch(editor,instance=>{
 if(!instance)return
 props.port.onmessage=({data})=>{
   if(data?.type==='editable')editable.value=!!data.enabled
   if(data?.type==='insert'&&editable.value&&typeof data.html==='string'){
      if(!instance.chain().focus().insertContent(data.html).run())send('error')
   }
 }
 observer?.disconnect()
 const host=instance.view.dom.closest('.paper')
 if(host){
  observer=new ResizeObserver(([entry])=>host.style.setProperty('--clinical-scale',String(Math.min(1,Math.max(.36,(entry.contentRect.width-2)/(210*96/25.4))))))
  observer.observe(host)
 }
 send('ready',instance.getHTML())
},{flush:'post'})
onBeforeUnmount(()=>{ observer?.disconnect();props.port.close() })
function source(){
 const bytes=Uint8Array.from(atob(__WRITER_CODE__),s=>s.charCodeAt(0))
 const link=document.createElement('a')
 link.href=URL.createObjectURL(new Blob([bytes],{type:'application/gzip'}))
 link.download='rehab-writer-source.json.gz'
 link.click()
 setTimeout(()=>URL.revokeObjectURL(link.href),60000)
}
</script>
<style>
.ProseMirror div[data-page-break="true"]{border-top:1px dashed #759398;margin:18px 0;position:relative}
.ProseMirror div[data-page-break="true"]::after{content:"分页符";position:absolute;top:-11px;left:46%;background:white;padding:0 8px;font-size:12px;color:#57747a}
*{box-sizing:border-box}
body{margin:0;color:#1e3346;font:14px system-ui,'Microsoft Yahei',sans-serif;background:#f0f4f7}
.tools{background:white;border-bottom:1px solid #dfe7ec;display:flex;align-items:center;gap:2px;overflow:auto;white-space:nowrap;padding:6px 9px;min-height:46px}
.tools button{border:none;cursor:pointer;background:white;padding:6px 8px;border-radius:5px;color:#31485b;font:inherit;font-size:13px}
.tools button:hover,.tools .active{color:#01665c;background:#e4f5f1}
.tools button:nth-child(5){font-weight:800}.tools button:nth-child(6){font-style:italic}.tools button:nth-child(7){text-decoration:underline}
.tools a{color:#587181;font-size:12px;padding:4px 7px;margin-left:auto}
.paper{padding:12px;height:calc(100dvh - 47px);overflow:auto;overscroll-behavior:contain}
.prose-v3{margin:auto;max-width:none}
.paper .ProseMirror{outline:none;white-space:pre-wrap}
.paper p.is-editor-empty:first-child::before{content:attr(data-placeholder);color:#7b8c9a;float:left;pointer-events:none;height:0}
</style>
