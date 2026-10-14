VERSION ?= dev

.PHONY: help console build test dmg exe release clean

help:
	@echo "make console   build the ptype console for this machine"
	@echo "make test      run the Go tests"
	@echo "make dmg       package the macOS .app + .dmg"
	@echo "make exe       cross-compile the Windows .exe (+ zip)"
	@echo "make release   dmg + exe"
	@echo "make clean     remove dist/"

console:
	CGO_ENABLED=0 go build -ldflags "-s -w -X main.version=$(VERSION)" -o ptype .

test:
	go test ./...

dmg:
	VERSION=$(VERSION) bash packaging/macos.sh

exe:
	VERSION=$(VERSION) bash packaging/windows.sh

release: dmg exe

clean:
	rm -rf dist
