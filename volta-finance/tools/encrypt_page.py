r"""Encrypt the built Volta_Finance.html for the public repo -> Volta_Finance.enc
(opened by public/finance/index.php after the login). The plain page is never committed: the repo is public.
Usage:  python encrypt_page.py [page.html] [out.enc]          default page: the build in the data folder
        python encrypt_page.py --decrypt [in.enc] out.html    check, or get the page back
The key is not stored anywhere: PBKDF2-SHA256 of a secret the server already has, the 'voltastoredb' password in
config.php (gitignored; same value here and on the server), with a random salt in the file. If that password is ever
changed, run this again with the new one and commit the .enc; until then /finance/ answers 503. Nothing here prints it.
Format: b"VFIN2\0" + salt(16) + nonce(12) + tag(16) + AES-256-GCM(gzip(page)). An unchanged page leaves the .enc
untouched, so it makes no empty commits."""
import gzip, hashlib, os, re, sys
from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

MAGIC, ITER, HEAD = b'VFIN2\0', 300_000, 6 + 16 + 12 + 16
VF_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = os.environ.get('VOLTA_FIN_DATA', 'D:/all/volta/Volta_Accounting')
CONFIGS = [os.environ.get('VOLTA_CONFIG_PHP'), os.path.join(os.path.dirname(VF_DIR), 'config.php'),
           'C:/Users/Lenovo/Desktop/reporting/config.php']   # a linked worktree has no config.php of its own


def secret():
    path = next((p for p in CONFIGS if p and os.path.isfile(p)), None)
    if not path:
        raise RuntimeError('config.php not found')   # not sys.exit: sync_and_publish.py --watch must survive it
    m = re.search(r"'voltastoredb'\s*=>\s*\[.*?'password'\s*=>\s*'((?:[^'\\]|\\.)*)'", open(path, encoding='utf-8').read(), re.S)
    pw = re.sub(r"\\(['\\])", r'\1', m.group(1)) if m else ''
    if len(pw) < 16 or pw == 'CHANGE_ME':
        raise RuntimeError("no usable 'voltastoredb' password in " + path)
    return pw.encode()


def key_for(salt):
    return hashlib.pbkdf2_hmac('sha256', secret(), b'volta-finance-page' + salt, ITER, 32)


def decrypt(raw):
    if raw[:6] != MAGIC:
        raise ValueError('not a VFIN2 file')
    salt, nonce, tag = raw[6:22], raw[22:34], raw[34:HEAD]
    return gzip.decompress(AESGCM(key_for(salt)).decrypt(nonce, raw[HEAD:] + tag, MAGIC))


def encrypt_file(src, dst):
    page = open(src, 'rb').read()
    if os.path.exists(dst):
        try:
            if decrypt(open(dst, 'rb').read()) == page:
                return False
        except (InvalidTag, ValueError):
            pass  # another password or format: write it again
    salt, nonce = os.urandom(16), os.urandom(12)
    ct = AESGCM(key_for(salt)).encrypt(nonce, gzip.compress(page, 9, mtime=0), MAGIC)
    with open(dst, 'wb') as f:
        f.write(MAGIC + salt + nonce + ct[-16:] + ct[:-16])
    return True


if __name__ == '__main__':
    args, ENC = sys.argv[1:], os.path.join(VF_DIR, 'Volta_Finance.enc')
    if args[:1] == ['--decrypt']:
        src, dst = (args[1], args[2]) if len(args) > 2 else (ENC, args[1])
        open(dst, 'wb').write(decrypt(open(src, 'rb').read()))
        print(dst, 'written')
    else:
        dst = args[1] if len(args) > 1 else ENC
        print(dst, 'written' if encrypt_file(args[0] if args else os.path.join(BASE, 'Volta_Finance.html'), dst) else 'unchanged')
