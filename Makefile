VERSION ?= dev

.PHONY: help console server dmg exe release clean

help:
	@echo "make console   build the Go console for this machine (controller/ptype)"
	@echo "make server    bundle the box (server/dist/server.mjs)"
	@echo "make dmg       package the macOS .app + .dmg"
	@echo "make exe       cross-compile the Windows .exe (+ zip)"
	@echo "make release   dmg + exe + server"
	@echo "make clean     remove dist/"

console:
	cd controller && CGO_ENABLED=0 go build -ldflags "-s -w -X main.version=$(VERSION)" -o ptype .

server:
	npm run build:api

dmg:
	VERSION=$(VERSION) bash packaging/macos.sh

exe:
	VERSION=$(VERSION) bash packaging/windows.sh

release: dmg exe server

clean:
	rm -rf dist
