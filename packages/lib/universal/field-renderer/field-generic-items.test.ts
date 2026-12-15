import Konva from 'konva';
import { describe, expect, it } from 'vitest';

import { excludeRecipientNameFromBounds, RECIPIENT_NAME_LABEL } from './field-generic-items';

/**
 * The recipient name label must not count towards a field's bounds.
 *
 * `upsertRecipientNameLabel` draws the recipient's name above the field, as
 * a child of the field's group, at `y = -(fontSize + 4)`. Konva measures a
 * group as the union of its children, so the label made every field measure
 * 18px taller than it is and start 18px higher than it does.
 *
 * Both of the things that read that measurement were wrong because of it:
 * the editor stores a moved or resized field from
 * `fieldGroup.getClientRect()`, and `Konva.Transformer` sizes its handles
 * from the same call.
 *
 * A `Konva.Rect` stands in for the label here. Konva measures text through
 * a canvas, which is not available in this environment, and the geometry is
 * what is under test -- the helper only cares that a child carries the
 * label's name and contributes to the group's bounds.
 */
const LABEL_HEIGHT = 18;

const FIELD = { x: 300, y: 200, width: 142, height: 30 };

const measure = (group: Konva.Group) => {
  const { x, y, width, height } = group.getClientRect({ skipStroke: true, skipShadow: true });

  return { x, y, width, height };
};

const createLabel = () =>
  new Konva.Rect({
    name: RECIPIENT_NAME_LABEL,
    x: 0,
    y: -LABEL_HEIGHT,
    width: FIELD.width,
    height: LABEL_HEIGHT,
  });

const createFieldGroup = ({ withLabel }: { withLabel: boolean }) => {
  const group = new Konva.Group({ x: FIELD.x, y: FIELD.y });

  group.add(new Konva.Rect({ name: 'field-rect', x: 0, y: 0, width: FIELD.width, height: FIELD.height }));

  if (withLabel) {
    group.add(createLabel());
  }

  return group;
};

const fieldBounds = { x: FIELD.x, y: FIELD.y, width: FIELD.width, height: FIELD.height };

describe('excludeRecipientNameFromBounds', () => {
  it('shows the problem it exists to solve', () => {
    const group = createFieldGroup({ withLabel: true });

    // Not patched. The label drags the top edge up and the height out.
    expect(measure(group)).toEqual({
      x: FIELD.x,
      y: FIELD.y - LABEL_HEIGHT,
      width: FIELD.width,
      height: FIELD.height + LABEL_HEIGHT,
    });
  });

  it('measures the field rather than the field plus its label', () => {
    const group = createFieldGroup({ withLabel: true });

    excludeRecipientNameFromBounds(group);

    expect(measure(group)).toEqual(fieldBounds);
  });

  it('leaves the label visible', () => {
    const group = createFieldGroup({ withLabel: true });

    excludeRecipientNameFromBounds(group);
    measure(group);

    expect(group.findOne(`.${RECIPIENT_NAME_LABEL}`)?.visible()).toBe(true);
  });

  /* `upsertFieldGroup` runs on every render and reuses the group, so this is
     called again and again on the same node. */
  it('can be applied repeatedly without stacking up', () => {
    const group = createFieldGroup({ withLabel: true });

    excludeRecipientNameFromBounds(group);
    excludeRecipientNameFromBounds(group);
    excludeRecipientNameFromBounds(group);

    expect(measure(group)).toEqual(fieldBounds);
  });

  /* A render rebuilds the children, so the label is a different object each
     time. The patch has to find it by name rather than hold on to one. */
  it('keeps working after a render replaces the label', () => {
    const group = createFieldGroup({ withLabel: true });

    excludeRecipientNameFromBounds(group);

    group.removeChildren();
    group.add(new Konva.Rect({ name: 'field-rect', x: 0, y: 0, width: 200, height: 44 }));
    group.add(createLabel());

    expect(measure(group)).toEqual({ x: FIELD.x, y: FIELD.y, width: 200, height: 44 });
  });

  /* The label is only drawn while editing, so most fields never have one. */
  it('leaves a field with no label alone', () => {
    const group = createFieldGroup({ withLabel: false });

    excludeRecipientNameFromBounds(group);

    expect(measure(group)).toEqual(fieldBounds);
  });

  it('leaves an already hidden label hidden', () => {
    const group = createFieldGroup({ withLabel: true });
    const label = group.findOne(`.${RECIPIENT_NAME_LABEL}`);

    label?.visible(false);
    excludeRecipientNameFromBounds(group);

    expect(measure(group)).toEqual(fieldBounds);
    expect(label?.visible()).toBe(false);
  });
});
