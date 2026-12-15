import { useLayoutEffect, useRef, useState } from "react";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import { Bold, Code, Italic, List, ListOrdered, Underline } from "lucide-react";
import { isSafeHttpUrl } from "../shell/safe-http-url";
import type { NoteFieldProps } from "./WorkbenchNoteField";

const tools = [
  ["bold", "加粗", Bold, "toggleBold"], ["italic", "斜体", Italic, "toggleItalic"],
  ["underline", "下划线", Underline, "toggleUnderline"], ["bulletList", "无序列表", List, "toggleBulletList"],
  ["orderedList", "有序列表", ListOrdered, "toggleOrderedList"], ["code", "行内代码", Code, "toggleCode"],
] as const;

// Only the Markdown underline extension needs raw tags. Keep other markup inert.
function markdown(text: string) {
  return text.replace(/<(?!\/?u>)/gi, "&lt;");
}

export default function WorkbenchRichNoteEditor(props: NoteFieldProps) {
  const { value, disabled, readOnly, focus, label, describedBy } = props;
  const host = useRef<HTMLDivElement>(null);
  const instance = useRef<Editor | null>(null);
  const latest = useRef(props);
  const lastValue = useRef(value);
  const [active, setActive] = useState<string[]>([]);
  useLayoutEffect(() => { latest.current = props; });

  useLayoutEffect(() => {
    const editor: Editor = new Editor({
      element: host.current!,
      extensions: [
        StarterKit.configure({
          link: { openOnClick: false, isAllowedUri: isSafeHttpUrl, autolink: false },
          trailingNode: false,
        }),
        Markdown.configure({ markedOptions: { breaks: true } }),
      ],
      contentType: "markdown",
      content: markdown(lastValue.current),
      editable: !latest.current.disabled && !latest.current.readOnly,
      editorProps: {
        attributes: { role: "textbox", "aria-multiline": "true", "aria-label": label,
          ...(describedBy ? { "aria-describedby": describedBy } : {}) },
        handlePaste(view, event) {
          const plain = event.clipboardData?.getData("text/plain");
          if (!plain) return false;
          if (view.state.selection.$from.parent.type.spec.code) {
            view.dispatch(view.state.tr.insertText(plain).scrollIntoView());
            return true;
          }
          // Prefer the plain Markdown representation to arbitrary clipboard HTML.
          if (/\n|\*\*|^[-*+] |^\d+\. |^#{1,6} |<u>|\x60/.test(plain)) {
            return editor.commands.insertContent(markdown(plain), { contentType: "markdown" });
          }
          view.dispatch(view.state.tr.insertText(plain).scrollIntoView());
          return true;
        },
        handleKeyDown(_view, event) {
          if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !event.isComposing) {
            event.preventDefault();
            host.current?.closest("form")?.requestSubmit();
            return true;
          }
          return false;
        },
      },
      onUpdate: ({ editor }) => {
        lastValue.current = editor.isEmpty ? "" : editor.getMarkdown();
        latest.current.onChange(lastValue.current);
      },
      onTransaction: ({ editor }) => {
        const next = tools.filter(([name]) => editor.isActive(name)).map(([name]) => name);
        setActive(current => current.join() === next.join() ? current : next);
      },
    });
    instance.current = editor;
    return () => { instance.current = null; editor.destroy(); };
  }, [label, describedBy]);

  useLayoutEffect(() => {
    const editor = instance.current;
    if (!editor) return;
    if (value !== lastValue.current) {
      lastValue.current = value;
      editor.commands.setContent(markdown(value), { contentType: "markdown", emitUpdate: false });
    }
    const editable = !disabled && !readOnly;
    if (editor.isEditable !== editable) editor.setEditable(editable, false);
  }, [value, disabled, readOnly]);

  useLayoutEffect(() => {
    if (focus && !disabled && !readOnly) instance.current?.commands.focus(undefined, { scrollIntoView: false });
  }, [focus, disabled, readOnly]);

  return <div className="wb-note-field">
    <div className="wb-note-tools" role="group" aria-label="笔记格式">
      {tools.map(([name, title, Icon, command]) => <button key={name} type="button" aria-label={title} title={title}
        aria-pressed={active.includes(name)} disabled={disabled || readOnly}
        onMouseDown={event => event.preventDefault()}
        onClick={() => instance.current?.chain().focus()[command]().run()}>
        <Icon size={16} aria-hidden />
      </button>)}
    </div>
    <div className="wb-note-markdown wb-note-input" ref={host} data-empty={!value} />
  </div>;
}
