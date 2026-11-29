import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/Button';
import { Modal } from '../../components/Modal';
import { resolveTopicIconKey, TopicIcon } from '../../components/TopicIcon';
import { useToast } from '../../context/ToastContext';
import { dataStore } from '../../data/store';
import { TOPIC_COLOR_PALETTE, TOPIC_ICON_OPTIONS } from '../../types/models';
import type { Topic, TopicIconKey, Visibility } from '../../types/models';
import styles from '../../components/NewTopicModal.module.css';

interface EditTopicModalProps {
  open: boolean;
  topic: Topic;
  onClose: () => void;
}

export function EditTopicModal({ open, topic, onClose }: EditTopicModalProps) {
  const { effectiveViewer } = useAuth();
  const { showToast } = useToast();

  const [name, setName] = useState(topic.name);
  const [description, setDescription] = useState(topic.description);
  const [color, setColor] = useState(topic.color);
  const [icon, setIcon] = useState<TopicIconKey>(resolveTopicIconKey(topic.icon, topic.name));
  const [visibility, setVisibility] = useState<Visibility>(topic.visibility);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setName(topic.name);
      setDescription(topic.description);
      setColor(topic.color);
      setIcon(resolveTopicIconKey(topic.icon, topic.name));
      setVisibility(topic.visibility);
      setError(null);
    }
  }, [open, topic]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!name.trim()) {
      setError('Topic name is required.');
      return;
    }

    try {
      setSubmitting(true);
      setError(null);
      await dataStore.updateTopic(effectiveViewer, topic.id, {
        name,
        description,
        color,
        icon,
        visibility,
      });
      showToast('Topic updated.', 'success');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update topic.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      title="Edit topic"
      onClose={() => {
        if (!submitting) {
          onClose();
        }
      }}
      maxWidth="sm"
    >
      <form className={styles.form} onSubmit={handleSubmit} noValidate>
        <div className={styles.field}>
          <label htmlFor="edit-topic-name" className={styles.label}>
            Name
          </label>
          <input
            id="edit-topic-name"
            type="text"
            className={styles.input}
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
          />
        </div>

        <div className={styles.field}>
          <label htmlFor="edit-topic-description" className={styles.label}>
            Description
          </label>
          <textarea
            id="edit-topic-description"
            className={styles.textarea}
            rows={3}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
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
          <label htmlFor="edit-topic-visibility" className={styles.label}>
            Visibility
          </label>
          <select
            id="edit-topic-visibility"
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
          <Button variant="ghost" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={submitting}>
            {submitting ? 'Saving…' : 'Save changes'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
