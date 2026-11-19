# A stand-in for a database: accepts TCP connections on 5432 and says hello.
import socket
s = socket.socket(); s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
s.bind(("", 5432)); s.listen()
print("fake-db listening on :5432", flush=True)
while True:
    c, addr = s.accept()
    print(f"connection from {addr[0]}", flush=True)
    c.sendall(b"hello from fake-db\n"); c.close()
