// Tool messages: everything inside a Container (Components V2), no accent colour.
// The ephemeral flag is decided when we defer/reply; here we only build the message.
const {
  ContainerBuilder, TextDisplayBuilder, MediaGalleryBuilder, MediaGalleryItemBuilder, FileBuilder,
  SeparatorBuilder, SeparatorSpacingSize, AttachmentBuilder, MessageFlags,
} = require('discord.js');

const gallery = (url) => new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(url));
const divider = () => new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small);

// blocks: string | { sep:true } | { code, lang } | { row } | { image:{buffer,name} } | { imageUrl } | { file:{buffer,name} }
// outer: action rows placed under the container (outside the box)
function build(blocks, { outer = [] } = {}) {
  const c = new ContainerBuilder();
  const files = [];
  for (const b of blocks) {
    if (typeof b === 'string') {
      c.addTextDisplayComponents(new TextDisplayBuilder().setContent(b.slice(0, 3900)));
    } else if (b.sep) {
      c.addSeparatorComponents(divider());
    } else if (b.code !== undefined) {
      c.addTextDisplayComponents(new TextDisplayBuilder().setContent(`\`\`\`${b.lang || ''}\n${b.code}\n\`\`\``));
    } else if (b.row) {
      c.addActionRowComponents(b.row);
    } else if (b.image) {
      files.push(new AttachmentBuilder(b.image.buffer, { name: b.image.name }));
      c.addMediaGalleryComponents(gallery(`attachment://${b.image.name}`));
    } else if (b.imageUrl) {
      c.addMediaGalleryComponents(gallery(b.imageUrl));
    } else if (b.file) {
      files.push(new AttachmentBuilder(b.file.buffer, { name: b.file.name }));
      c.addFileComponents(new FileBuilder().setURL(`attachment://${b.file.name}`));
    }
  }
  return {
    flags: MessageFlags.IsComponentsV2,
    components: [c, ...outer],
    files,
    allowedMentions: { parse: [] },
  };
}

// Same ephemeral message, visible only to the person who clicked
const ephemeral = (msg) => ({ ...msg, flags: msg.flags | MessageFlags.Ephemeral });

// r = { text, code, lang, image:{buffer,name}, imageUrl, files:[{buffer,name}] }
// Empty fields are skipped (an image/file without text shows no text)
function toMessage(r) {
  const blocks = [];
  let body = r.text || '';
  if (r.code) body += `${body ? '\n' : ''}\`\`\`${r.lang || ''}\n${r.code}\n\`\`\``;
  if (body) blocks.push(body);
  if (r.image) blocks.push({ image: r.image });
  if (r.imageUrl) blocks.push({ imageUrl: r.imageUrl });
  if (r.files?.length) {
    if (blocks.length) blocks.push({ sep: true });
    for (const f of r.files) blocks.push({ file: f });
  }
  return build(blocks);
}

const errorMessage = (msg) => build([`**Error:** ${msg}`]);

module.exports = { build, toMessage, errorMessage, ephemeral };
