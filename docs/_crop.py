from PIL import Image

src = r"C:\Users\Admin（无密码）\.dsh\attachments\v1\objects\17\17a62f385666caeec354eff4cfff2fdf68ee96cd3895f3ef275f51bd578cd03b.png"
out = r"C:\Users\Admin（无密码）\Documents\deepseek-harness\default-workspace\dsh-plugin-doctor\docs\panel.png"

im = Image.open(src)
print(im.size)
crop = im.crop((700, 150, 1540, 1130))
crop.save(out, optimize=True)
print("saved", crop.size)
