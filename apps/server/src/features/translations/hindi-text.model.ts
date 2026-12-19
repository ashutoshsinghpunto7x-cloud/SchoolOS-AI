import mongoose, { Schema } from 'mongoose';

/** Cache of short strings shown to parents in Hindi: single name words ("Sharma")
 *  and labels ("Unit Test 1"). Not tied to a school or a person, so each word is
 *  translated once ever. Posts and events keep their own translation, because staff check those. */
export interface IHindiText {
  kind: 'name' | 'label';
  source: string;
  hindi: string;
}

const hindiTextSchema = new Schema<IHindiText>(
  {
    kind:   { type: String, required: true, enum: ['name', 'label'] },
    source: { type: String, required: true },
    hindi:  { type: String, required: true },
  },
  { timestamps: true, versionKey: false },
);

hindiTextSchema.index({ kind: 1, source: 1 }, { unique: true });

export const HindiText = mongoose.model<IHindiText>('HindiText', hindiTextSchema);
