import { Plus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent, FormEvent, RefObject } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/Button';
import { ButtonLink } from '../../components/ButtonLink';
import { Chip } from '../../components/Chip';
import { Cover } from '../../components/Cover';
import { NewTopicModal } from '../../components/NewTopicModal';
import { dataStore } from '../../data/store';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import type { Page } from '../../types/models';
import { nextCover, randomCover } from '../../utils/covers';
import { readDocumentFile, TITLE_MAX_CHARS } from '../../utils/documentFile';
import type { DocumentFile } from '../../utils/documentFile';
import styles from './UploadPage.module.css';

/** Pressing Upload in the top bar while here starts again. */
export function UploadPage() {
  return <UploadSteps key={useLocation().key} />;
}

function UploadSteps() {
  const [file, setFile] = useState<DocumentFile | null>(null);
  const [saved, setSaved] = useState<Page | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  // Keyboard and screen readers follow to the new step.
  const step = saved ? 'saved' : file ? 'check' : 'choose';
  const lastStep = useRef(step);
  useEffect(() => {
    if (lastStep.current !== step) {
      lastStep.current = step;
      headingRef.current?.focus();
    }
  }, [step]);

  // A file dropped next to the drop area would otherwise replace the app in this tab.
  useEffect(() => {
    const keepOut = (event: globalThis.DragEvent) => {
      if (event.defaultPrevented || !event.dataTransfer?.types.includes('Files')) {
        return;
      }
      event.preventDefault();
      event.dataTransfer.dropEffect = 'none';
    };
    window.addEventListener('dragover', keepOut);
    window.addEventListener('drop', keepOut);
    return () => {
      window.removeEventListener('dragover', keepOut);
      window.removeEventListener('drop', keepOut);
    };
  }, []);

  return (
    <div className={styles.page}>
      {saved ? (
        <section className={styles.step}>
          <h1 ref={headingRef} tabIndex={-1} className={styles.heading}>
            {saved.title} is in your library
          </h1>
          <p className={styles.muted}>Only you can open it.</p>
          <div className={styles.actions}>
            <ButtonLink to={`/topics/${saved.topicId}/${saved.id}`} variant="primary">
              Open
            </ButtonLink>
            <ButtonLink to="/">Back to library</ButtonLink>
            <Button
              variant="ghost"
              onClick={() => {
                setFile(null);
                setSaved(null);
              }}
            >
              Add another
            </Button>
          </div>
        </section>
      ) : file ? (
        <CheckStep file={file} headingRef={headingRef} onSaved={setSaved} onBack={() => setFile(null)} />
      ) : (
        <ChooseStep headingRef={headingRef} onFile={setFile} />
      )}
    </div>
  );
}

type HeadingRef = RefObject<HTMLHeadingElement | null>;

function ChooseStep({ headingRef, onFile }: { headingRef: HeadingRef; onFile: (file: DocumentFile) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFiles = async (files: File[]) => {
    if (reading) {
      return;
    }
    if (files.length > 1) {
      setError('Add one file at a time.');
      return;
    }
    if (files.length === 0) {
      setError('Only Markdown or HTML files can be added.');
      return;
    }
    setError(null);
    setReading(true);
    try {
      onFile(await readDocumentFile(files[0], 'any'));
    } catch (err) {
      setError(err instanceof Error ? err.message : "This file couldn't be read.");
    } finally {
      setReading(false);
    }
  };

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const files = [...(event.target.files ?? [])];
    event.target.value = ''; // choosing the same file again must count as a change
    if (files.length > 0) {
      void handleFiles(files);
    }
  };

  const handleDragOver = (event: DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    setDragOver(true);
  };

  const handleDrop = (event: DragEvent) => {
    event.preventDefault();
    setDragOver(false);
    void handleFiles([...event.dataTransfer.files]);
  };

  return (
    <section className={styles.step}>
      <h1 ref={headingRef} tabIndex={-1} className={styles.heading}>
        Add a document
      </h1>
      <div
        className={`${styles.drop} ${dragOver ? styles.dropOver : ''}`}
        onDragOver={handleDragOver}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            setDragOver(false);
          }
        }}
        onDrop={handleDrop}
      >
        <Sheets />
        <p className={styles.dropText}>Drop a Markdown or HTML file here</p>
        <input
          ref={inputRef}
          type="file"
          accept=".md,.markdown,.html,.htm"
          className="sr-only"
          onChange={handleChange}
          tabIndex={-1}
          aria-hidden="true"
        />
        <Button variant="primary" onClick={() => inputRef.current?.click()}>
          {reading ? 'Reading…' : 'Choose a file'}
        </Button>
        <p className={styles.muted}>Markdown up to 1 MB, HTML up to 5 MB. HTML files should have their images and fonts built in.</p>
      </div>
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}

function Sheets() {
  return (
    <svg className={styles.sheets} viewBox="0 0 160 120" aria-hidden="true" focusable="false">
      <g transform="rotate(-9 58 62)">
        <rect className={styles.sheetBack} x={26} y={16} width={64} height={86} rx={8} />
        <path className={styles.sheetBackLines} d="M38 36H78M38 50H70M38 64H78" />
      </g>
      <g transform="rotate(7 100 62)">
        <rect className={styles.sheetFront} x={68} y={18} width={64} height={86} rx={8} />
        <path className={styles.sheetFrontLines} d="M80 38H120M80 52H112M80 66H120" />
        <circle className={styles.sheetDot} cx={86} cy={86} r={6} />
      </g>
    </svg>
  );
}

interface CheckStepProps {
  file: DocumentFile;
  headingRef: HeadingRef;
  onSaved: (page: Page) => void;
  onBack: () => void;
}

function CheckStep({ file, headingRef, onSaved, onBack }: CheckStepProps) {
  const { effectiveViewer } = useAuth();
  const [searchParams] = useSearchParams();
  const { data: topics, error: topicsError, reload } = useAsyncResource(
    () => dataStore.getTopics(effectiveViewer),
    [effectiveViewer],
  );

  const [title, setTitle] = useState(file.title);
  const [cover, setCover] = useState(randomCover);
  const [picked, setPicked] = useState<string | null>(null);
  const [newTopicOpen, setNewTopicOpen] = useState(false);
  const [missing, setMissing] = useState({ title: false, topic: false });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<{ message: string } | null>(null); // an object, so the same message twice counts as new
  const savingRef = useRef(false); // a second click can come before the buttons are disabled
  const titleRef = useRef<HTMLInputElement>(null);
  const topicsRef = useRef<HTMLDivElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);
  const saveErrorRef = useRef<HTMLParagraphElement>(null);

  const topicId = picked ?? topics?.find((topic) => topic.id === searchParams.get('topic'))?.id;

  const pick = (id: string) => {
    setPicked(id);
    setMissing((prev) => ({ ...prev, topic: false }));
  };

  // The button may have lost the focus when it was disabled, and the message pushes it down.
  useEffect(() => {
    if (saveError) {
      saveRef.current?.focus();
      saveErrorRef.current?.scrollIntoView({ block: 'nearest' });
      saveRef.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [saveError]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (savingRef.current) {
      return;
    }
    setMissing({ title: !title.trim(), topic: !topicId });
    if (!title.trim()) {
      titleRef.current?.focus();
      return;
    }
    if (!topicId) {
      topicsRef.current?.querySelector('button')?.focus();
      return;
    }

    savingRef.current = true;
    setSaving(true);
    setSaveError(null);
    try {
      onSaved(
        file.format === 'html'
          ? await dataStore.createHtmlPage(effectiveViewer, {
              topicId,
              title,
              cover,
              searchText: file.searchText,
              source: file.source,
            })
          : await dataStore.createPage(effectiveViewer, {
              topicId,
              title,
              cover,
              contentMd: file.source,
              visibility: 'private',
            }),
      );
    } catch (err) {
      setSaveError({ message: err instanceof Error ? err.message : 'The document was not saved. Try again.' });
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <>
      <form onSubmit={handleSubmit} noValidate>
        <fieldset className={styles.check} disabled={saving} role="presentation">
          <div className={styles.coverColumn}>
            <Cover cover={cover} />
            <Button onClick={() => setCover(nextCover(cover))}>Try another cover</Button>
          </div>

          <div className={styles.fields}>
            <div className={styles.intro}>
              <h1 ref={headingRef} tabIndex={-1} className={styles.fileHeading}>
                {file.fileName} is ready
              </h1>
              {file.warnings.map((warning) => (
                <p key={warning} className={styles.warning}>
                  {warning}
                </p>
              ))}
            </div>

            <div className={styles.field}>
              <label htmlFor="upload-title" className={styles.label}>
                Title
              </label>
              <input
                ref={titleRef}
                id="upload-title"
                type="text"
                className={styles.titleInput}
                value={title}
                onChange={(event) => {
                  setTitle(event.target.value);
                  if (event.target.value.trim()) {
                    setMissing((prev) => ({ ...prev, title: false }));
                  }
                }}
                maxLength={TITLE_MAX_CHARS}
                required
                aria-invalid={missing.title}
                aria-describedby={missing.title ? 'upload-title-error' : undefined}
              />
              {missing.title ? (
                <p id="upload-title-error" className={styles.error} role="alert">
                  Enter a title.
                </p>
              ) : null}
            </div>

            <div className={styles.field}>
              <span id="upload-topic-label" className={styles.label}>
                Topic
              </span>
              <div
                ref={topicsRef}
                className={styles.chips}
                role="group"
                aria-labelledby="upload-topic-label"
                aria-describedby={missing.topic ? 'upload-topic-error' : undefined}
              >
                {topics?.map((topic) => (
                  <Chip key={topic.id} pressed={topic.id === topicId} onClick={() => pick(topic.id)}>
                    {topic.name}
                  </Chip>
                ))}
                <Button variant="ghost" onClick={() => setNewTopicOpen(true)}>
                  <Plus size={16} aria-hidden="true" />
                  <span>New topic</span>
                </Button>
              </div>
              {missing.topic ? (
                <p id="upload-topic-error" className={styles.error} role="alert">
                  Choose a topic.
                </p>
              ) : null}
              {!topics && topicsError ? (
                <div className={styles.actions}>
                  <p className={styles.error} role="alert">
                    {topicsError}
                  </p>
                  <Button onClick={() => void reload()}>Retry</Button>
                </div>
              ) : null}
            </div>

            {saveError ? (
              <p ref={saveErrorRef} className={styles.error} role="alert">
                {saveError.message}
              </p>
            ) : null}

            <div className={styles.actions}>
              <Button ref={saveRef} type="submit" variant="primary">
                {saving ? 'Adding…' : 'Add to library'}
              </Button>
              <Button variant="ghost" onClick={onBack}>
                Choose another file
              </Button>
            </div>
          </div>
        </fieldset>
      </form>

      {/* Outside the form: it has a form of its own. */}
      <NewTopicModal open={newTopicOpen} onClose={() => setNewTopicOpen(false)} onCreated={(topic) => pick(topic.id)} />
    </>
  );
}
