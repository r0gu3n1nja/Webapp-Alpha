import { useState } from 'react';
import type { FormEvent } from 'react';
import { useAuth } from '../auth/AuthContext';
import { useToast } from '../context/ToastContext';
import { dataStore } from '../data/store';
import { TOPIC_COLOR_PALETTE, TOPIC_ICON_OPTIONS } from '../types/models';
import type { Topic, TopicIconKey, Visibility } from '../types/models';
import { Button } from './Button';
import { Modal } from './Modal';
import styles from './NewTopicModal.module.css';
import { TopicIcon } from './TopicIcon';

interface NewTopicModalProps {
  open: boolean;
  onClose: () => void;
  onCreated?: (topic: Topic) => void;
}

export function NewTopicModal({ open, onClose, onCreated }: NewTopicModalProps) {
  const { effectiveViewer } = useAuth();
  const { showToast } = useToast();

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState(TOPIC_COLOR_PALETTE[0].value);
  const [icon, setIcon] = useState<TopicIconKey>('shield');
  const [visibility, setVisibility] = useState<Visibility>('private');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const resetForm = () => {
    setName('');
    setDescription('');
    setColor(TOPIC_COLOR_PALETTE[0].value);
    setIcon('shield');
    setVisibility('private');
    setError(null);
  };

  const handleClose = () => {
    if (!submitting) {
      resetForm();
      onClose();
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!name.trim()) {
      setError('Topic name is required.');
      return;
    }

    try {
      setSubmitting(true);
      setError(null);
      const created = await dataStore.createTopic(effectiveViewer, {
        name,
        description,
        color,
        icon,
        visibility,
      });
      showToast(`Created topic "${created.name}".`, 'success');
      resetForm();
      onClose();
      onCreated?.(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create topic.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal open={open} title="New topic" onClose={handleClose} maxWidth="sm">
      <form className={styles.form} onSubmit={handleSubmit} noValidate>
        <div className={styles.field}>
          <label htmlFor="topic-name" className={styles.label}>
            Name
          </label>
          <input
            id="topic-name"
            type="text"
            className={styles.input}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g. OpenTelemetry"
            autoFocus
            required
          />
        </div>

        <div className={styles.field}>
          <label htmlFor="topic-description" className={styles.label}>
            Description
          </label>
          <textarea
            id="topic-description"
            className={styles.textarea}
            rows={3}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Short summary of what you are learning in this topic"
          />
        </div>

        <fieldset className={styles.fieldset}>
          <legend className={styles.label}>Topic icon</legend>
          <div className={styles.swatches}>
            {TOPIC_ICON_OPTIONS.map((option) => {
              const selected = icon === option.key;
              return (
                <button
                  key={option.key}
                  type="button"
                  className={`${styles.swatch} ${selected ? styles.swatchSelected : ''}`}
                  onClick={() => setIcon(option.key)}
                  aria-label={`Select ${option.label} icon`}
                  aria-pressed={selected}
                >
                  <span style={{ color }} className={styles.iconGlyph}>
                    <TopicIcon icon={option.key} size={15} />
                  </span>
                  <span className={styles.swatchLabel}>{option.label}</span>
                </button>
              );
            })}
          </div>
        </fieldset>

        <fieldset className={styles.fieldset}>
          <legend className={styles.label}>Topic colour</legend>
          <div className={styles.swatches}>
            {TOPIC_COLOR_PALETTE.map((swatch) => {
              const selected = color === swatch.value;
              return (
                <button
                  key={swatch.value}
                  type="button"
                  className={`${styles.swatch} ${selected ? styles.swatchSelected : ''}`}
                  onClick={() => setColor(swatch.value)}
                  aria-label={`Select ${swatch.label} colour`}
                  aria-pressed={selected}
                >
                  <span
                    className={styles.swatchCircle}
                    style={{ backgroundColor: swatch.value }}
                    aria-hidden="true"
                  />
                  <span className={styles.swatchLabel}>{swatch.label}</span>
                </button>
              );
            })}
          </div>
        </fieldset>

        <div className={styles.field}>
          <label htmlFor="topic-visibility" className={styles.label}>
            Visibility
          </label>
          <select
            id="topic-visibility"
            className={styles.select}
            value={visibility}
            onChange={(event) => setVisibility(event.target.value as Visibility)}
          >
            <option value="private">Private (only you)</option>
            <option value="friends">Friends (signed-in friends, read-only)</option>
            <option value="link">Anyone with link</option>
          </select>
        </div>

        {error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : null}

        <div className={styles.actions}>
          <Button variant="ghost" onClick={handleClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={submitting}>
            {submitting ? 'Creating…' : 'Create topic'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
