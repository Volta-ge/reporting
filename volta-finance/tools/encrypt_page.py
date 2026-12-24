r"""Encrypt the built Volta_Finance.html for the public repo -> Volta_Finance.enc
(opened by public/finance/index.php after the login, with config.php's 'finance_page_key').
Usage:  python encrypt_page.py [page.html] [out.enc]
        python encrypt_page.py --new-key      create the key file once (refuses to overwrite)
The key (base64, 32 bytes) is in the data folder, never in git: <VOLTA_FIN_DATA>/finance_page_key.txt,
or the file named by env VOLTA_FIN_KEY_FILE. Nothing here prints it.
Format: b"VFIN1" + nonce(12) + tag(16) + AES-256-GCM(gzip(page)). An unchanged page leaves the .enc untouched, so
it makes no empty commits."""
import base64, gzip, os, sys
from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

MAGIC = b'VFIN1'
VF_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
KEY_FILE = os.environ.get('VOLTA_FIN_KEY_FILE') or os.path.join(
    os.environ.get('VOLTA_FIN_DATA', 'D:/all/volta/Volta_Accounting'), 'finance_page_key.txt')


def load_key():
    key = base64.b64decode(open(KEY_FILE, encoding='ascii').read().strip(), validate=True)
    if len(key) != 32:
        sys.exit('bad key length in ' + KEY_FILE)
    return key


def decrypt(raw, key):
    return gzip.decompress(AESGCM(key).decrypt(raw[5:17], raw[33:] + raw[17:33], MAGIC))


def encrypt_file(src, dst):
    key, page = load_key(), open(src, 'rb').read()
    if os.path.exists(dst):
        raw = open(dst, 'rb').read()
        try:
            if raw[:5] == MAGIC and decrypt(raw, key) == page:
                return False
        except InvalidTag:
            pass  # another key: write it again with this one
    nonce = os.urandom(12)
    ct = AESGCM(key).encrypt(nonce, gzip.compress(page, 9, mtime=0), MAGIC)
    with open(dst, 'wb') as f:
        f.write(MAGIC + nonce + ct[-16:] + ct[:-16])
    return True


if __name__ == '__main__':
    args = sys.argv[1:]
    if args == ['--new-key']:
        with open(KEY_FILE, 'x', encoding='ascii') as f:
            f.write(base64.b64encode(os.urandom(32)).decode() + '\n')
        print('key file created:', KEY_FILE)
    else:
        src = args[0] if args else os.path.join(VF_DIR, 'Volta_Finance.html')
        dst = args[1] if len(args) > 1 else os.path.join(VF_DIR, 'Volta_Finance.enc')
        print(dst, 'written' if encrypt_file(src, dst) else 'unchanged')
