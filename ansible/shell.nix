{
  pkgs ? import <nixpkgs> { },
}:

pkgs.mkShell {
  buildInputs = [
    pkgs.ansible
  ];

  shellHook = ''
    alias apb="ansible-playbook"
  '';
}
