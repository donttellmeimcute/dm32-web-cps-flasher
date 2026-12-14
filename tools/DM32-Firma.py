"""Windows 10/11, Python 3.9+, Git for Windows (OpenSSL), GitHub CLI."""
import tempfile, os, sys, ctypes, shutil, subprocess, base64, secrets, pathlib, plistlib, json, datetime
from ctypes import wintypes
from tkinter import Tk, messagebox, filedialog
P = pathlib.Path
TEAM = 'HV9TQBP67W'
APP = TEAM + '.io.github.donttellmeimcute.dm32cps'
REPO = 'donttellmeimcute/dm32-web-cps-flasher'
TITLE = 'DM32 CPS - Apple Distribution'

class Blob(ctypes.Structure):
    _fields_ = [('size', wintypes.DWORD), ('ptr', ctypes.c_void_p)]

def dpapi(data, protect):
    buf = ctypes.create_string_buffer(data)
    src, dst = Blob(len(data),ctypes.addressof(buf)),Blob()
    fn = ctypes.windll.crypt32.CryptProtectData if protect else ctypes.windll.crypt32.CryptUnprotectData
    if not fn(ctypes.byref(src),None,None,None,None,1,ctypes.byref(dst)):
        raise RuntimeError('Windows no pudo proteger o recuperar la clave local.')
    try:
        return ctypes.string_at(dst.ptr,dst.size)
    finally:
        ctypes.windll.kernel32.LocalFree(ctypes.c_void_p(dst.ptr))

def run(args, data=b'', password=None):
    env = {k:v for k,v in os.environ.items() if k not in ('GH_DEBUG','DEBUG','GH_HOST','GH_REPO')}
    env.update(GH_HOST='github.com',GH_PROMPT_DISABLED='1',GH_NO_UPDATE_NOTIFIER='1')
    if password: env['DM32_P12_PASS']=password.decode('ascii')
    p = subprocess.run(args,input=data,capture_output=True,env=env,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
    if p.returncode:
        raise RuntimeError('Falló '+P(args[0]).name+' '+args[1]+'. Comprueba archivos, permisos y sesión. Para GitHub usa gh auth login en una terminal.')
    return p.stdout

def ssl(*args,data=b''):
    return run([openssl,*args],data)

def pick(label,pattern):
    f=filedialog.askopenfilename(title=label,initialdir=str(P.home()/'Downloads'),filetypes=[(label,pattern)])
    if not f: sys.exit()
    return P(f)

def validate(cert,profile,priv):
    pem=ssl('x509','-inform','DER',data=cert)
    subject=ssl('x509','-noout','-subject','-nameopt','RFC2253','-checkend','0',data=pem)
    if b'CN=Apple Distribution:' not in subject or ('OU='+TEAM).encode() not in subject:
        raise RuntimeError('El certificado no es Apple Distribution del equipo esperado.')
    if ssl('x509','-noout','-pubkey',data=pem)!=ssl('pkey','-pubout',data=priv):
        raise RuntimeError('El certificado no coincide con el CSR de este equipo.')
    pl=plistlib.loads(ssl('cms','-verify','-noverify','-inform','DER','-binary',data=profile))
    ent=pl['Entitlements']
    if (ent.get('application-identifier')!=APP or ent.get('get-task-allow') is not False or
        TEAM not in pl['TeamIdentifier'] or cert not in pl['DeveloperCertificates'] or
        'ProvisionedDevices' in pl or pl.get('ProvisionsAllDevices') or not ent.get('beta-reports-active') or
        pl['ExpirationDate']<=datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None)):
        raise RuntimeError('El perfil no corresponde a DM32 CPS, al certificado o a App Store Connect.')
    return pem

def package(priv,pem,pwd):
    return run([openssl,'pkcs12','-export','-keypbe','PBE-SHA1-3DES','-certpbe','PBE-SHA1-3DES','-macalg','sha1','-passout','env:DM32_P12_PASS','-name','DM32 CPS'],priv+pem,pwd)

def request(key):
    pwd=secrets.token_hex(32).encode()
    with tempfile.TemporaryDirectory() as td:
        enc=P(td)/'key.enc'
        enc.write_bytes(run([openssl,'pkey','-aes256','-passout','env:DM32_P12_PASS'],key,pwd))
        return run([openssl,'req','-new','-sha256','-key',str(enc),'-passin','env:DM32_P12_PASS','-subj','/CN=DM32 CPS Distribution'],password=pwd)

def main():
    global openssl
    base=P(os.environ['LOCALAPPDATA'])/'DM32-CPS-Signing'
    base.mkdir(exist_ok=True)
    openssl=shutil.which('openssl',path=os.environ['PATH']) or str(P(os.environ['ProgramFiles'])/'Git/usr/bin/openssl.exe')
    if not P(openssl).is_absolute() or not P(openssl).is_file():
        raise RuntimeError('Instala Git para Windows con OpenSSL y vuelve a ejecutar.')
    protected=base/'distribution.dpapi'
    if not protected.exists():
        key=ssl('genrsa','2048')
        with protected.open('xb') as f: f.write(dpapi(key,True))
    key=dpapi(protected.read_bytes(),False)
    csr=base/'DM32.certSigningRequest'
    csr.write_bytes(request(key))
    ssl('req','-verify','-noout','-in',str(csr))
    root.clipboard_clear()
    root.clipboard_append(str(csr))
    root.update()
    if not messagebox.askokcancel(TITLE,'CSR listo. La ruta pública está copiada. En Apple Developer pulsa Choose File, pega la ruta y abre el archivo.\n\n'+str(csr)+'\n\nEspera hasta tener el certificado .cer, el perfil .mobileprovision y la clave .p8 descargados. Entonces pulsa Aceptar. Cancelar conserva el CSR para después.'):
        return
    gh=shutil.which('gh',path=os.environ['PATH']) or str(P(os.environ['ProgramFiles'])/'GitHub CLI/gh.exe')
    if not P(gh).is_absolute() or not P(gh).is_file():
        raise RuntimeError('Instala GitHub CLI y ejecuta gh auth login.')
    rules=json.loads(run([gh,'api','repos/'+REPO+'/environments/testflight/deployment-branch-policies']))
    if rules['total_count']!=1 or rules['branch_policies'][0]['name']!='main' or rules['branch_policies'][0]['type']!='branch':
        raise RuntimeError('Revisa la restricción de despliegue de testflight a main.')
    cer=pick('Apple Distribution','*.cer').read_bytes()
    profile=pick('Perfil App Store Connect de DM32 CPS','*.mobileprovision').read_bytes()
    pem=validate(cer,profile,key)
    p8=pick('Clave de DM32 CPS GitHub Actions','AuthKey_*.p8')
    api=p8.read_bytes().strip()
    if not api.startswith(b'-----BEGIN PRIVATE KEY-----') or b'prime256v1' not in ssl('pkey','-pubin','-text','-noout',data=ssl('pkey','-pubout',data=api)):
        raise RuntimeError('Formato de clave incorrecto.')
    pwd=secrets.token_hex(32).encode()
    p12=package(key,pem,pwd)
    values={'APPLE_CERTIFICATE_PASSWORD':pwd,'APPLE_CERTIFICATE_BASE64':base64.b64encode(p12),
            'APPLE_PROVISIONING_PROFILE_BASE64':base64.b64encode(profile),'APPSTORE_API_PRIVATE_KEY':api}
    for name,value in values.items():
        run([gh,'secret','set',name,'--env','testflight','--repo',REPO],value)
    messagebox.showinfo(TITLE,'Se guardaron los cuatro secretos en testflight. Conserva la clave .p8 en un lugar seguro y retírala de Descargas.')

if __name__=='__main__':
    root=Tk()
    root.withdraw()
    try: main()
    except RuntimeError as e: messagebox.showerror(TITLE,str(e))
    except Exception as e: messagebox.showerror(TITLE,'No se pudo completar la configuración. '+type(e).__name__)
