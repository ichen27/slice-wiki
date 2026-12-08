# The four cases

Every page that comes from the drive carries two properties and a list:

- `drive-checked`: the date the page was last compared with its source documents, as `YYYY-MM-DD`.
- `drive-rev`: the version number the page had when that comparison was saved.
- **Sources**: the last section of the page, one link for each document it was written from.

Two questions sort a page.

## Question 1: did the drive change?

Yes, if any document under Sources was last changed **on or after** the `drive-checked` date.

- Use the document's last-changed time, not the time it was created.
- "On or after" is deliberate. A document changed later on the same day as the last check must not be missed. The cost is reading a document once more than needed.
- A source that is a folder has changed if any file in it, at any depth, was changed or added on or after the date.
- Some pages use only the names of what a folder holds, such as a list of past projects. For those, compare the names in the folder with the names on the page. The folder has changed only if the names differ. A file edited inside it does not matter.

## Question 2: did the wiki change?

Yes, if the page's version (`rev` from `read_page`) is **above** its `drive-rev`.

- Equal means nobody has saved the page since the last refresh.
- Any save counts: an edit by hand, an edit through an AI, a rename.

## What to do

| Drive changed | Wiki changed | Case | What to do |
| --- | --- | --- | --- |
| Yes | No | Drive is newer | Read the changed documents and bring the page up to date. |
| No | Yes | Wiki is newer | Leave the page. Report the document as behind. |
| Yes | Yes | Both changed | Save nothing. Show the member both and let them choose. |
| No | No | Up to date | Nothing to do. |

## Drive is newer

1. Read every changed source document in full. Read the unchanged ones too if the page mixes facts from several.
2. Rewrite the page (`references/writing-a-page.md`).
3. If nothing the page says needs to change, still save it with the new `drive-checked` and `drive-rev`, so the document is not read again next time. Say "no change to the text" in the note.

## Wiki is newer

Someone corrected or added to the page after the last refresh, and the documents have not moved. The page stays as it is.

- Report it: the page, who changed it last and when, and which document is now behind.
- Do not copy the page's changes into the drive. This skill never writes there.
- If the member tells you the page is right and wants it marked as settled, save the page unchanged except for today's `drive-checked` and the new `drive-rev`.

## Both changed

1. Read the changed documents.
2. Use `page_history` to see who changed the page since `drive-rev`, and their notes.
3. List each point where the document and the page now differ. For each, show both wordings and ask the member which stands. Do not recommend the newer one just because it is newer: a typo fix in a document is newer than a real correction on the page.
4. Write the page from their answers, with today's `drive-checked` and the new `drive-rev`.
5. If the member is not sure, save nothing and leave the page in the report as waiting for a person.

## The numbers to write on a save

- `drive-checked`: today's date.
- `drive-rev`: the `rev` you read, plus one. A save always raises the version by one, so the saved page's version and its `drive-rev` match.
- Pass the `rev` you read to `write_page`. If the save is refused, someone changed the page meanwhile: read it again and sort it again.
