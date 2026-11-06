from fastapi import Depends, HTTPException, Request, status
from app.common.dependencies import get_current_user
from app.core.opa import check_opa_permission

def require_permission(path_override: str = None, action_permission: str = None):
    """
    Dependency FastAPI yang mengirim path + action_permission ke OPA.

    - path_override:       override path yang dikirim ke OPA (default = path
                           request). Pakai ini bila endpoint dipasang dengan
                           prefix router dan OPA ingin menerima path ringkas.
    - action_permission:   permission string (mis. "approve:role_request")
                           yang akan dicocokkan oleh Rule 2 prodi.rego. Tanpa
                           parameter ini, hanya Rule 0 (SysAdmin) dan Rule 1
                           (portal/me) yang bisa match → efektif hanya admin
                           yang bisa akses endpoint di luar rule 1.
    """
    async def permission_dependency(
        request: Request,
        current_user: dict = Depends(get_current_user)
    ):
        target_path = path_override or request.url.path
        allowed = await check_opa_permission(
            user_payload=current_user,
            path=target_path,
            action_permission=action_permission,
            method=request.method
        )
        if not allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Akses ditolak: Kebijakan OPA memblokir permintaan ini"
            )
        return current_user

    return permission_dependency